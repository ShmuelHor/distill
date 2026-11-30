import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { looksLikeHeader, parseHeader, readChat, splitMerged } from './formats/chat.ts'
import { readable, whoIsMe, type ChatItem } from './formats/chatView.ts'
import { fixLinks, linkify } from './links.ts'
import { orderWords } from './bidi.ts'
import { lean } from './formats/lean.ts'
import { distill, type Options, type PageInput } from './index.ts'
import { isNoise, isReactionsBar } from './noise.ts'
import { similarity } from './similarity.ts'
import { imageTokens, savedPercent, textTokens } from './tokens.ts'
import type { OcrPage, OcrWord } from './types.ts'

const load = (n: string): PageInput => ({ page: JSON.parse(readFileSync(`fixtures/ocr/${n}.json`, 'utf8')), name: `${n}.png`, lastModified: 0 })
const jobPages = !existsSync('fixtures/ocr/IMG_3537.json') ? [] : [3543, 3542, 3541, 3540, 3539, 3538, 3537].map((n) => load(`IMG_${n}`))
const auto: Options = { dedupe: true, manual: false }
const rows = (s: string) => s.split('\n').filter((l) => l.trim())

/** The fixtures are private screenshots, so a fresh clone does not have them. */
describe.skipIf(!existsSync('fixtures/expected'))('fixtures', () => {
  const fixtures: [string, () => PageInput[], Partial<Options>, string][] = [
    ['post-he', () => [load('post-he')], {}, 'post'],
    ['chat-he', () => [load('chat-he')], {}, 'chat'],
    ['chat-he-2', () => [load('chat-he-2')], {}, 'chat'],
    ['job', () => jobPages, {}, 'job'],
    ['job-lean', () => jobPages, { lean: true }, 'job'],
  ]
  it.each(fixtures)('%s', (name, pages, options, type) => {
    const r = distill(pages(), { ...auto, ...options })
    const expected = rows(readFileSync(`fixtures/expected/${name}.txt`, 'utf8'))
    const actual = rows(r.text)
    expect(r.type).toBe(type)
    expect(actual.length, r.text).toBe(expected.length)
    const shape = (l: string) => [/^\s*/.exec(l)![0], l.startsWith('- '), /^(?:Me|\?|\p{Lu}\p{L}+ \p{Lu}\p{L}+): /u.exec(l)?.[0]]
    actual.forEach((line, i) => {
      expect(shape(line), line).toEqual(shape(expected[i]))
      expect(similarity(line.trim(), expected[i].trim()), `${line}\n${expected[i]}`).toBeGreaterThanOrEqual(0.95)
    })
  })

  it('keeps everything in the original', () => {
    expect(distill([load('post-he')], auto).original).toContain('דף הבית')
    expect(distill(jobPages, { ...auto, lean: true }).original).toContain('Who We Are')
  })
  it('the type can be forced', () => expect(distill([load('post-he')], { ...auto, type: 'job' }).type).toBe('job'))
  it('includes media text and hashtags on request', () => {
    const r = distill([load('post-he')], { ...auto, includeMediaText: true, stripHashtags: false })
    expect(r.text).toContain('#Fullstack')
    expect(r.text).toContain('Developer\n')
  })
  it('keeps the times on request', () => {
    const r = distill([load('chat-he')], { ...auto, chatTimes: true })
    expect(r.text).toMatch(/^\[18:19\] \p{L}+ \p{L}+: /mu)
    expect(r.me).toMatch(/^\p{L}+ \p{L}+$/u)
  })
})

describe('chat header', () => {
  it.each([
    ['18:04 - [Recruiter Alpha', 'Recruiter Alpha', '18:04'],
    ['18119 . [Recruiter Alpha', 'Recruiter Alpha', '18:19'],
    ['18:05 > @Sample User £34', 'Sample User', '18:05'],
    ['Recruiter Alpha · 6:04 PM', 'Recruiter Alpha', '6:04 PM'],
    ['in מגייסת לדוגמה · 18:04', 'מגייסת לדוגמה', '18:04'],
  ])('%s', (text, name, time) => expect(parseHeader(text)).toEqual({ name, time }))
  it.each(['ניפגש ב 18:00', 'היי לכולם', 'דרושים 5 + פריטים לדוגמה'])('is not %s', (t) => expect(looksLikeHeader(t)).toBe(false))
  it('is split from a message only for a known name', () => {
    expect(splitMerged('תודה! ® 17:48 . [Recruiter Beta 12%', ['Recruiter Beta'])).toEqual({
      before: 'תודה!',
      header: { name: 'Recruiter Beta', time: '17:48' },
    })
    expect(splitMerged('ניפגש ב 18:00 - פלוני', ['Recruiter Beta'])).toBeNull()
  })
})

/** Lines of a page, 55px apart. English is left-aligned, Hebrew right-aligned; `>` insets a line, a blank is a paragraph gap, `*` is big. */
const screen = (texts: string[], y = 200): OcrPage => {
  const lines: OcrPage['lines'] = []
  let top = y
  for (const raw of texts) {
    if (!raw) {
      top += 70
      continue
    }
    const text = raw.replace(/^[>*]/, '')
    const inset = raw.startsWith('>') ? 60 : 0
    const height = raw.startsWith('*') ? 70 : 34
    const width = Math.min(900, text.length * 13)
    const rtl = /[א-ת]/.test(text)
    const x0 = rtl ? 950 - inset - width : 50 + inset
    const bbox = { x0, x1: x0 + width, y0: top, y1: top + height }
    const words: OcrWord[] = text.split(' ').map((t) => ({ text: t, confidence: 92, bbox }))
    lines.push({ text, words, confidence: 92, lineHeight: height, bbox })
    top += height + 21
  }
  return { width: 1000, height: 2500, lines }
}

/** A chat screen of right-aligned lines, 60px apart. `#` starts a centered line. */
const chat = (texts: string[], top = ['Recruiter Alpha', '0 פעיל כעת']): OcrPage => ({
  width: 1000,
  height: 2500,
  lines: [...top, ...texts].map((raw, i) => {
    const text = raw.replace(/^#/, '')
    const x1 = raw.startsWith('#') ? 500 + text.length * 7 : 900
    const y0 = i < top.length ? 50 + i * 60 : 250 + i * 60
    const words = text.split(' ').reverse().reduce<OcrWord[]>((all, t) => {
      const x0 = (all.at(-1)?.bbox.x1 ?? x1 - text.length * 14 - 14) + 14
      return [...all, { text: t, confidence: 92, bbox: { x0, x1: x0 + t.length * 14, y0, y1: y0 + 36 } }]
    }, [])
    return { text, words: words.reverse(), confidence: 92, lineHeight: 36, bbox: { x0: words.at(-1)!.bbox.x0, x1, y0, y1: y0 + 36 } }
  }),
})
const input = (page: OcrPage): PageInput => ({ page, name: '', lastModified: 0 })

describe('chat', () => {
  it('merges overlapping screens and inherits the sender', () => {
    const a = chat(['18:04 - Recruiter Alpha', 'שורה ראשונה', 'שורה שנייה', '18:05 - Sample User', 'תשובה אחת', 'תשובה שתיים'])
    const b = chat(['תשובה אחת', 'תשובה שתיים', 'תשובה שלוש', '18:09 - Recruiter Alpha', 'סיימנו'])
    expect(distill([input(b), input(a)], auto).text).toBe(
      'Recruiter Alpha: שורה ראשונה\n  שורה שנייה\nMe: תשובה אחת\n  תשובה שתיים\n  תשובה שלוש\nRecruiter Alpha: סיימנו',
    )
  })
  it('never guesses the sender after a gap', () => {
    const r = distill([input(chat(['18:04 - Recruiter Alpha', 'שורה ראשונה'])), input(chat(['משהו אחר לגמרי', 'ועוד משהו']))], auto)
    expect(r.text).toBe('Recruiter Alpha: שורה ראשונה\n[…]\n?: משהו אחר לגמרי\n  ועוד משהו')
  })
  it('does not confuse headers of the same person', () => {
    const r = distill([input(chat(['18:04 - Recruiter Alpha', 'אחת', '18:08 - Recruiter Alpha'])), input(chat(['18:09 - Recruiter Alpha', 'שתיים']))], auto)
    expect(r.text).toContain('[…]')
  })
  it('formats centered dates only', () => {
    const { text } = distill([input(chat(['18:04 - Recruiter Alpha', 'מתי?', 'היום', '#אתמול', '18:05 - Sample User', 'טוב']))], auto)
    expect(text).toBe('Recruiter Alpha: מתי?\n  היום\n--- אתמול ---\nMe: טוב')
  })
  it('uses only the setting in a group', () => {
    const page = chat(['18:04 - Sample User', 'אחת', '18:05 - Other Person', 'שתיים', '18:06 - Recruiter Alpha', 'שלוש'])
    expect(readChat([page], '').me).toBeNull()
    expect(readChat([page], 'Other Person').me).toBe('Other Person')
  })
  it('never guesses who the user is', () => {
    const ask = (p: OcrPage, myName = '') => whoIsMe(distill([input(p)], { ...auto, type: 'chat', myName }).chat!)
    const two = ['18:04 - Sample User', 'אחת', '18:05 - Recruiter Alpha', 'שתיים']
    const group = [...two, '18:06 - Other Person', 'שלוש']
    expect(ask(chat(two))).toEqual([])
    expect(ask(chat(two, []))).toEqual(['Sample User', 'Recruiter Alpha'])
    expect(ask(chat(two, []), 'Sample User')).toEqual([])
    expect(ask(chat(group, []))).toEqual(['Sample User', 'Recruiter Alpha', 'Other Person'])
    // The top bar is misread, or it is a group's title: the only sender may be the partner.
    expect(ask(chat(['18:04 - Recruiter Alpha', 'אחת'], ['Team Title', '0 פעיל כעת']))).toEqual(['Recruiter Alpha'])
    expect(ask(chat(['18:04 - Recruiter Alpha', 'אחת']))).toEqual([])
  })
  it('keeps a message that looks like a button', () => {
    expect(distill([input(chat(['18:04 - Recruiter Alpha', 'עוד', '18:05 - Sample User', 'הודעה']))], auto).text).toBe('Recruiter Alpha: עוד\nMe: הודעה')
  })
})

describe('noise', () => {
  it.each(['Like', '…see more', 'הגשת מועמדות 2( ) שמירה (', 'דף הבית משרות רשת התראות עוד', '1,204 reactions', '3h', '5 שעות', '3h • Edited', '+ לעקוב', '~~ =', 'x'])(
    'removes %s', (t) => expect(isNoise(t)).toBe(true))
  it.each(['להגשת מועמדות והפרטים המלאים:', 'I like this', '4+ years', 'Share your work', 'משרה מלאה', '- Go'])(
    'keeps %s', (t) => expect(isNoise(t)).toBe(false))
  it('knows the bar under a post', () => {
    expect(isReactionsBar('Like Comment Repost Send')).toBe(true)
    expect(isReactionsBar('120 12 comments 3 reposts')).toBe(true)
    expect(isReactionsBar('Like')).toBe(false)
  })
})

describe('lean', () => {
  const run = (...texts: string[]) => lean(texts.map((text) => ({ text, breakBefore: true }))).map((b) => b.text)
  it('drops intro sections up to the next heading', () => {
    expect(run('About Us', 'We are great.', 'Requirements:', '- Go', 'קצת עלינו', 'חברה מצליחה.', 'דרישות:', '- ניסיון')).toEqual([
      'Requirements:', '- Go', 'דרישות:', '- ניסיון',
    ])
  })
  it('drops legal paragraphs and nothing else', () => {
    expect(run('Benefits:', '- Lunch', 'We are an equal opportunity employer.')).toEqual(['Benefits:', '- Lunch'])
  })
})

it('estimates tokens', () => {
  expect(textTokens('abcd 1234')).toBe(2)
  expect(textTokens('שלום')).toBe(2)
  expect(imageTokens(1179, 2556)).toBe(1512)
  expect(imageTokens(300, 250)).toBe(100)
  expect(savedPercent(378, [{ width: 1179, height: 2556 }])).toBe(75)
  expect(savedPercent(9, [])).toBe(0)
})

const run = (texts: string[], o: Partial<Options> = {}) => distill([input(screen(texts))], { ...auto, ...o })

describe('links, emails and phones', () => {
  it.each([
    ['https: //lnkd.in/abC', 'https://lnkd.in/abC'],
    ['see www .site.com', 'see www.site.com'],
    ['Inkd.in/Ab 1nkd.in/x', 'lnkd.in/Ab lnkd.in/x'],
    ['https:// -', 'https://'],
    ['mail: Na.Me@example.com', 'mail: Na.Me@example.com'],
  ])('%s', (raw, fixed) => expect(fixLinks(raw)).toBe(fixed))
  it('are never noise', () => {
    for (const t of ['0500000000', '+972 50-000-0000', 'name@example.com', 'https://x.io/---__--']) expect(isNoise(t), t).toBe(false)
  })
  it('join a broken URL without a space', () => {
    expect(run(['Apply here: https:// -', 'lnkd.in/abCD12', 'Thanks'], { type: 'post' }).text).toContain('https://lnkd.in/abCD12')
  })
  it('keep the digits of a phone number in order', () => {
    const at = (text: string, x0: number): OcrWord => ({ text, confidence: 90, bbox: { x0, x1: x0 + 90, y0: 0, y1: 30 } })
    expect(orderWords([at('בטלפון', 500), at('050', 100), at('000', 200), at('0000', 300)], true).map((w) => w.text)).toEqual(['בטלפון', '050', '000', '0000'])
  })
})

describe('chat patterns', () => {
  it('starts with the profile and drops nothing after it', () => {
    const p = chat(['1st · Recruiter Alpha', 'Co-Founder at Company Y', '#היום', '18:04 - Recruiter Alpha', 'שלום'])
    expect(distill([input(p)], auto).text).toBe('[Chat with Recruiter Alpha (1st) — Co-Founder at Company Y]\n--- היום ---\nRecruiter Alpha: שלום')
  })
  it('drops a headerless group at the start', () => {
    expect(distill([input(chat(['בלי כותרת', '18:04 - Recruiter Alpha', 'שלום']))], auto).text).toBe('Recruiter Alpha: שלום')
  })
  it('joins consecutive groups of one sender', () => {
    expect(distill([input(chat(['18:04 - Recruiter Alpha', 'אחת', '18:09 - Recruiter Alpha', 'שתיים']))], auto).text).toBe('Recruiter Alpha: אחת\n  שתיים')
  })
  it.each(['ניידים · לפני 1 שעות', 'Active now', 'Active 5m ago', 'Mobile · 1h ago', 'לא מחובר'])('status %s', (s) => {
    expect(readChat([chat(['18:04 - Recruiter Alpha', 'אחת', '18:05 - Sample User', 'שתיים'], ['Recruiter Alpha', s])], '').me).toBe('Sample User')
  })
  it('reads a header without a space', () => expect(parseHeader('@Sample User10:36 -')).toEqual({ name: 'Sample User', time: '10:36' }))
  it('reads a header with a part of a known name', () => {
    const p = chat(['18:04 - Recruiter Alpha', 'אחת', '18:05 - Sample User', 'שתיים', 'Recruiter18:09 - חס', 'שלוש'])
    expect(distill([input(p)], auto).text).toBe('Recruiter Alpha: אחת\nMe: שתיים\nRecruiter Alpha: שלוש')
  })
  it('marks attachments', () => {
    const p = chat(['18:04 - Recruiter Alpha', 'CV_2024.pdf', 'PDF 11 KB', 'תודה רבה לך', '0:32', 'ההודעה נמחקה', '© 1', '~~'])
    expect(distill([input(p)], auto).text).toBe('Recruiter Alpha: [file: CV_2024.pdf]\n  תודה רבה לך\n  [voice message]\n  [deleted]')
  })
  it('marks a photo by the empty space', () => {
    const p = chat(['18:04 - Recruiter Alpha', 'תראה', 'יפה נכון'])
    for (const l of p.lines.slice(4)) l.bbox = { ...l.bbox, y0: l.bbox.y0 + 600, y1: l.bbox.y1 + 600 }
    expect(distill([input(p)], auto).text).toBe('Recruiter Alpha: תראה\n  [image]\n  יפה נכון')
  })
  it('marks a link preview', () => {
    const p = chat(['18:04 - Recruiter Alpha', 'תסתכל על זה', 'כותרת הכתבה', 'example.com', 'תודה לך מאוד'])
    for (const l of p.lines.slice(4, 6)) for (const b of [l.bbox, ...l.words.map((w) => w.bbox)]) [b.x0, b.x1] = [b.x0 - 80, b.x1 - 80]
    expect(distill([input(p)], auto).text).toBe('Recruiter Alpha: תסתכל על זה\n  [link: כותרת הכתבה — example.com]\n  תודה לך מאוד')
  })
  it('works in English', () => {
    const r = run(['Recruiter Alpha', 'Active now', '', 'Sample User · 6:04 PM', 'Hello there', 'Recruiter Alpha · 6:05 PM', 'Hi there', '', '', 'Write a message'])
    expect(r.text).toBe('Me: Hello there\nRecruiter Alpha: Hi there')
  })
})

describe('post patterns', () => {
  const top = ['Sample User · 2nd Follow', 'CTO at Acme', '3h · Edited']
  const bar = 'Like Comment Repost Send'
  const post = (...t: string[]) => rows(run([...top, ...t], { type: 'post' }).text)
  const author = 'Sample User — CTO at Acme'
  it('keeps the post whose body is visible', () => {
    const r = run(['Tail of one.', bar, 'Other Person liked this', ...top, 'The whole body of this post is here.', 'And more of it.'], { type: 'post' })
    expect(rows(r.text)).toEqual([author, 'The whole body of this post is here.', 'And more of it.'])
  })
  it('reads a repost with commentary', () => {
    expect(post('So true, read it.', '>Other Person · 3rd+', '>VP at Beta', '>2d', '>The original words.', bar)).toEqual([
      'Reposted by Sample User: So true, read it.', 'Other Person — VP at Beta', 'The original words.',
    ])
  })
  it('accepts a misread age, by its small letters', () => {
    const p = screen(['Dana Doe · 2nd Follow', 'CTO at Acme', '. NIVY 3 o', 'We are hiring.'])
    p.lines[2].lineHeight = 23
    expect(rows(distill([input(p)], { ...auto, type: 'post' }).text)).toEqual(['Dana Doe — CTO at Acme', 'We are hiring.'])
  })
  it('reads a poll', () => {
    expect(post('Which one?', 'React 70%', 'Vue 30%', '120 votes · 2d left', bar)).toEqual([author, 'Which one?', '- React (70%)', '- Vue (30%)'])
  })
  it('marks media instead of its text', () => {
    expect(post('Read this.', 'See translation', '', 'A great article', 'example.com', bar)).toEqual([author, 'Read this.', '[link: A great article — example.com]'])
    expect(post('My slides.', 'See translation', '', 'Deck of things', '12 pages', bar)).toEqual([author, 'My slides.', '[document: Deck of things]'])
    expect(post('Watch.', 'See translation', '', '0:45', bar)).toEqual([author, 'Watch.', '[video]'])
  })
  it('makes list items of emoji and numbers', () => {
    expect(post('Why:', '✅ Fast', '🔹 Simple', '1. Cheap')).toEqual([author, 'Why:', '- Fast', '- Simple', '- Cheap'])
  })
  it('drops promoted, follower counts and the original link', () => {
    const r = run(['Acme Corp', '12,345 followers', 'Promoted', 'Buy our thing today.', 'See original', bar], { type: 'post' })
    expect(rows(r.text)).toEqual(['Acme Corp', 'Buy our thing today.'])
  })
  it('keeps the comments', () => {
    expect(post('Body text.', '12 reactions 3 comments', bar, 'Other Person · 2nd 3h', 'VP at Beta', 'Great point!', 'Like 2 Reply', 'Third Person · 3rd+', 'Thanks', 'Like Reply')).toEqual([
      author, 'Body text.', 'Comments:', '- Other Person: Great point!', '- Third Person: Thanks',
    ])
  })
})

describe('job patterns', () => {
  const top = ['Acme', '*Backend Engineer', 'Tel Aviv, Israel · 2 days ago', '', 'No longer accepting applications', '', '$120K - $150K', '', 'Remote', '']
  const job = (texts: string[], o: Partial<Options> = {}) => rows(run(texts, { type: 'job', ...o }).text)
  it('keeps the facts and the contacts, in English', () => {
    const text = job([
      ...top, 'Promoted', 'Actively reviewing applicants', 'How you match', 'You match 4 of 5', 'Meet the hiring team', 'Other Person · 2nd', 'HR at Acme', 'Job poster',
      'About the job', 'We build things.', 'Apply: name@example.com', 'Set alert for similar jobs', '416 applicants',
    ])
    expect(text).toEqual([
      'Acme', 'Backend Engineer', 'Tel Aviv, Israel · 2 days ago', 'No longer accepting applications', '$120K - $150K', 'Remote',
      'Meet the hiring team', '- Other Person (2nd) — HR at Acme Job poster', 'About the job', 'We build things.', 'Apply: name@example.com',
    ])
  })
  it('finds the title also beside a taller chip', () => {
    const p = screen([...top, 'About the job', 'We build things.'])
    p.lines.find((l) => l.text === 'Remote')!.lineHeight = 94
    expect(rows(distill([input(p)], { ...auto, type: 'job' }).text).slice(0, 3)).toEqual(['Acme', 'Backend Engineer', 'Tel Aviv, Israel · 2 days ago'])
  })
  it('reads a group of contacts', () => {
    expect(job([...top, 'People you can reach out to', 'Pat and 2 others in your network', 'About the job', 'Text.'])).toContain('- Pat and others in your network')
  })
  it('keeps the company card only in full mode', () => {
    const page = [...top, 'About the job', 'We build things.', 'Set alert for similar jobs', 'Off', 'About the company', 'Acme was founded in 1990.', 'Similar jobs', 'Other job']
    expect(job(page).slice(-2)).toEqual(['About the company', 'Acme was founded in 1990.'])
    expect(job(page, { lean: true }).at(-1)).toBe('We build things.')
  })
  it('accepts a Description heading', () => {
    expect(job([...top, 'Description', 'We build things.']).slice(-2)).toEqual(['Description', 'We build things.'])
  })
  it('hints at a cut description', () => {
    expect(run([...top, 'About the job', 'We build many…more'], { type: 'job' }).cutOff).toBe(true)
    expect(run([...top, 'About the job', 'We build many things.'], { type: 'job' }).cutOff).toBe(false)
  })
  it('keeps only the full text of a preview', () => {
    const a = screen([...top, 'About the job', 'The first line of the description is here', 'We build many… more'])
    const b = screen(['The first line of the description is here', 'We build many things for people.', 'The end of it all.'])
    const r = distill([input(b), input(a)], { ...auto, type: 'job' })
    expect(r.text.match(/We build/g)).toHaveLength(1)
    expect(r.text).toContain('We build many things for people.\nThe end of it all.')
    expect(r.cutOff).toBe(false)
  })
})

it('warns about different items, and keeps both', () => {
  const job = input(screen(['Acme', '*Backend Engineer', 'About the job', 'We build things.']))
  const talk = input(chat(['18:04 - Recruiter Alpha', 'שלום']))
  const r = distill([talk, job], auto)
  expect(r.unrelated).toEqual(new Set([0]))
  expect(r.text).toContain('We build things.')
  expect(r.text).toContain('Recruiter Alpha: שלום')
  expect(distill([job], auto).unrelated.size).toBe(0)
})

/** Private screenshots: only their OCR, only on the machine that has them. `npm run fixtures:ocr -- --extra` */
describe.skipIf(!existsSync('fixtures/ocr/extra'))('manual cases', () => {
  const permutations = <T>(list: T[]): T[][] =>
    list.length < 2 ? [list] : list.flatMap((x, i) => permutations([...list.slice(0, i), ...list.slice(i + 1)]).map((p) => [x, ...p]))
  // The folders are named after people, so they are listed, not written here.
  const root = 'fixtures/images/extra'
  const cases = ['chats', 'jobs'].flatMap((kind) =>
    (existsSync(`${root}/${kind}`) ? readdirSync(`${root}/${kind}`) : []).map((name, i): [string, string, string[]] => {
      const order = readFileSync(`${root}/${kind}/${name}/ORDER.txt`, 'utf8').match(/shot-\w+(?= ->|\s*$)/g) ?? []
      return [`${kind} ${i + 1}`, `${kind}/${name}`, order]
    }),
  )
  it.each(cases)('%s in any order', (_, dir, shots) => {
    const texts = permutations(shots).map((p) => {
      const r = distill(p.map((n) => ({ ...load(`extra/${dir}/${n}`), name: '' })), auto)
      expect(r.order.map((i) => p[i])).toEqual(shots)
      expect(r.gaps.size + r.duplicates.size + r.unrelated.size).toBe(0)
      return r.text
    })
    expect(new Set(texts).size).toBe(1)
  })
})

const labels = { with: 'צ׳אט עם {name}', me: 'אני', image: 'תמונה', voice: 'הודעה קולית', deleted: 'ההודעה נמחקה' }

describe('readable copy', () => {
  it('writes a chat in turns', () => {
    const p = chat([
      '1st · Recruiter Alpha', 'Partner at Acme', '#היום', '18:04 - Recruiter Alpha', 'שלום', 'מה נשמע', '18:05 - Sample User', 'CV_2024.pdf', 'PDF 11 KB',
      '18:06 - Sample User', 'תודה', '#אתמול', '18:07 - Sample User', '0:32', 'ההודעה נמחקה',
    ])
    const r = distill([input(p)], { ...auto, labels })
    expect(r.text).toBe(
      'צ׳אט עם Recruiter Alpha · Partner at Acme\n— היום —\n\nRecruiter:\nשלום\nמה נשמע\n\nאני:\n📎 CV_2024.pdf\nתודה\n\n— אתמול —\n\nאני:\n📎 הודעה קולית\n(ההודעה נמחקה)',
    )
    expect(r.chat?.items.flatMap((i) => (i.kind === 'message' ? i.lines : [])).find((l) => l.attachment?.type === 'file')?.attachment?.size).toBe('11 KB')
  })
  it('uses full names when first names repeat, and keeps unknown senders', () => {
    const say = (sender: string): ChatItem => ({ kind: 'message', sender, me: false, time: '9:00', lines: [{ text: 'x' }] })
    const c = { profile: null, partner: null, items: [say('Pat One'), say('Pat Two'), { kind: 'gap' } as ChatItem, say('?')] }
    expect(readable(c, labels, false)).toBe('Pat One:\nx\n\nPat Two:\nx\n\n[…]\n\n?:\nx')
    expect(readable(c, labels, true)).toContain('[9:00] Pat One:\nx')
  })
  it('puts blank lines between the sections of posts and jobs', () => {
    const post = run(['Dana Doe · 2nd Follow', 'CTO at Acme', '3h · Edited', 'We are hiring.', 'Requirements:', '- Go', '- Rust', 'Write to me.'], { type: 'post', labels })
    expect(post.text).toBe('Dana Doe — CTO at Acme\n\nWe are hiring.\n\nRequirements:\n- Go\n- Rust\n\nWrite to me.')
    const job = run(['Acme', '*Backend Engineer', 'Tel Aviv, Israel', 'About the job', 'We build.', 'What you do:', '- Go'], { type: 'job', labels })
    expect(job.text).toBe('Acme\nBackend Engineer\nTel Aviv, Israel\n\nAbout the job\nWe build.\n\nWhat you do:\n- Go')
  })
  it('has no Markdown', () => expect(run(['Bold', 'text']).text).not.toMatch(/\*\*|^#/m))
})

describe('linkify', () => {
  it.each([
    ['טלפון 0500000000.', '0500000000', 'tel:0500000000'],
    ['call +972 50-000-0000', '+972 50-000-0000', 'tel:+972500000000'],
    ['to name@example.com, please', 'name@example.com', 'mailto:name@example.com'],
    ['see https://lnkd.in/abC.', 'https://lnkd.in/abC', 'https://lnkd.in/abC'],
    ['see lnkd.in/abC', 'lnkd.in/abC', 'https://lnkd.in/abC'],
  ])('%s', (text, part, href) => {
    const parts = linkify(text)
    expect(parts).toContainEqual({ text: part, href })
    expect(parts.map((p) => p.text).join('')).toBe(text)
  })
  it.each(['ב31.10.2026', '8:00-17:00', 'javascript:alert(1)', '4+ years'])('leaves %s', (t) => expect(linkify(t)).toEqual([{ text: t }]))
})
