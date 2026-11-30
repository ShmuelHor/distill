import { existsSync, readFileSync, writeSync } from 'node:fs'
import { afterAll, describe, expect, it } from 'vitest'
import { textAccuracy } from '../../scripts/accuracy.ts'
import { toPlainText } from '../../scripts/plain-text.ts'
import { distill, type Options } from './index.ts'
import { similarity } from './similarity.ts'
import { textToPages } from './text.ts'
import type { OcrPage } from './types.ts'

const auto: Options = { dedupe: true, manual: false }
const run = (pages: OcrPage[], options: Partial<Options> = {}) =>
  distill(pages.map((page, i) => ({ page, name: '', lastModified: i })), { ...auto, ...options })
const fromText = (text: string, options: Partial<Options> = {}) => run(textToPages(text), options)

/** The fixtures are private screenshots, so a fresh clone does not have them. */
describe.skipIf(!existsSync('fixtures/expected') || !existsSync('fixtures/ocr'))('text-only fixtures', () => {
  const load = (n: string): OcrPage => JSON.parse(readFileSync(`fixtures/ocr/${n}.json`, 'utf8'))
  const job = () => [3537, 3538, 3539, 3540, 3541, 3542, 3543].map((n) => load(`IMG_${n}`))
  const flat = (s: string) => s.replace(/\s+/g, ' ').trim()
  const rows = (s: string) => s.split('\n').filter((l) => l.trim()).length
  const report: string[] = []
  const cases: [string, () => OcrPage[], Partial<Options>, string, number, number][] = [
    ['post-he', () => [load('post-he')], {}, 'post', 0.99, 0.98],
    ['chat-he', () => [load('chat-he')], {}, 'chat', 0.99, 0.98],
    ['chat-he-2', () => [load('chat-he-2')], {}, 'chat', 0.99, 0.95],
    ['job', job, {}, 'job', 0.99, 0.98],
    ['job-lean', job, { lean: true }, 'job', 0.98, 0.9],
  ]
  it.each(cases)('%s', (name, pages, options, type, minFound, minWhole) => {
    const file = `fixtures/expected/${name}.txt`
    const expected = readFileSync(file, 'utf8')
    const measure = (text: string) => ({
      found: textAccuracy(file, [text]).score,
      whole: similarity(flat(text), flat(expected)),
      rows: rows(text),
    })
    const result = fromText(toPlainText(pages()), options)
    const [image, text, bare] = [run(pages(), options).text, result.text, fromText(toPlainText(pages(), false), options).text].map(measure)
    const show = (m: typeof text) => `${(m.found * 100).toFixed(1)}% / ${(m.whole * 100).toFixed(1)}% / ${m.rows}`
    report.push(`| ${name} | ${show(image)} | ${show(text)} | ${show(bare)} | ${rows(expected)} |`)
    expect(result.type).toBe(type)
    expect(text.found).toBeGreaterThanOrEqual(minFound)
    expect(text.whole).toBeGreaterThanOrEqual(minWhole)
  })
  // Shown only with REPORT=1, so the regular run stays short.
  afterAll(() => {
    if (process.env.REPORT) writeSync(1, ['| | Image | Text | Text, no bullets | Expected lines |', ...report, ''].join('\n'))
  })
})

describe('text-only pipeline', () => {
  const chat = (...rows: string[]) => ['Recruiter Alpha', 'פעיל כעת', ...rows].join('\n')
  const body = ['The first line of this long text goes on', 'and the second line of it ends here.', 'A third line that only continues the page', 'and a fourth line, which ends the screen.']

  it('joins wrapped lines, up to punctuation or a bullet', () => {
    expect(fromText('one line\ngoes on.\nNext one:\n• item that\nwraps\n• second').text).toBe('one line goes on.\nNext one:\n- item that wraps\n- second')
  })
  it('never joins a heading to the section above it', () => {
    expect(fromText('• item\n• last item\nWhat we need:\n• Go').text).toBe('- item\n- last item\nWhat we need:\n- Go')
  })
  it('keeps a paragraph that a blank line separates', () => expect(fromText('one line\r\n\r\nanother line').text).toBe('one line\nanother line'))
  it('takes a long text below the end of the synthetic screen', () => {
    const names = Array.from({ length: 120 }, (_, i) => `${String.fromCharCode(97 + (i % 26)).repeat(6)}${String.fromCharCode(97 + Math.floor(i / 26)).repeat(6)} ends.`)
    expect(fromText(names.join('\n')).text.split('\n')).toEqual(names)
  })
  it('reads chat headers, dates and the partner', () => {
    const r = fromText(chat('היום', 'Recruiter Alpha · 18:04', 'שורה ראשונה', 'ממשיכה כאן.', 'Sample User · 18:05', 'תשובה', 'לכתוב הודעה…'))
    expect(r.text).toBe('--- היום ---\nRecruiter Alpha: שורה ראשונה\n  ממשיכה כאן.\nMe: תשובה')
    expect(r.me).toBe('Sample User')
  })
  it('keeps an emoji that ends a message', () => {
    expect(fromText(chat('Recruiter Alpha · 18:04', 'תודה 😊')).text).toBe('Recruiter Alpha: תודה 😊')
  })
  it('merges the screens of a chat', () => {
    const a = chat('Recruiter Alpha · 18:04', 'שורה ראשונה.', 'Sample User · 18:05', 'תשובה אחת.', 'תשובה שתיים.', 'לכתוב הודעה…')
    const b = chat('תשובה אחת.', 'תשובה שתיים.', 'Recruiter Alpha · 18:09', 'סיימנו', 'לכתוב הודעה…')
    expect(fromText(`${a}\n${b}`).text).toBe('Recruiter Alpha: שורה ראשונה.\nMe: תשובה אחת.\n  תשובה שתיים.\nRecruiter Alpha: סיימנו')
  })
  it('never guesses the sender after a gap', () => {
    const a = chat('Recruiter Alpha · 18:04', 'שורה ראשונה.', 'לכתוב הודעה…')
    expect(fromText(`${a}\n${chat('משהו אחר לגמרי.', 'לכתוב הודעה…')}`).text).toBe('Recruiter Alpha: שורה ראשונה.\n[…]\n?: משהו אחר לגמרי.')
  })
  it('keeps short repeated messages', () => {
    const r = fromText(chat('Recruiter Alpha · 18:04', 'תודה!', 'Sample User · 18:05', 'תודה!'))
    expect(r.text).toBe('Recruiter Alpha: תודה!\nMe: תודה!')
  })
  it('drops what two screens share, a pinned title and a cut line', () => {
    const once = fromText([...body, 'The end of it all.'].join('\n')).text
    const twice = ['Pinned title here.', ...body.slice(0, 3), 'and a fourth lxne', 'Pinned title here.', ...body.slice(1), 'The end of it all.']
    expect(fromText(twice.join('\n')).text.replace('Pinned title here.\n', '')).toBe(once)
  })
  it('lean mode keeps a requirement that is glued to a legal sentence', () => {
    const r = fromText('About the job\nQualifications:\n• Fluency in Welsh\nThis list is not exhaustive.', { lean: true })
    expect(r.text).toContain('Fluency in Welsh')
  })
  it('an empty text has no pages', () => expect(textToPages(' \n \n')).toEqual([]))
})
