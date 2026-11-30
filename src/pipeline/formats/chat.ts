import { isRtlLine } from '../bidi.ts'
import { cleanName } from './people.ts'
import type { Line } from '../cleanPage.ts'
import { domainOf, fixLinks, isLink, opensUrl } from '../links.ts'
import { attachmentMark, type Attachment, type ChatItem, type ChatLine, type Profile } from './chatView.ts'
import { glue } from '../join.ts'
import { median, normalize, similarity } from '../similarity.ts'
import type { OcrLine, OcrPage, OcrWord } from '../types.ts'

export const TOP_BAR = 0.12
const NAME = `(?<name>\\p{L}[\\p{L}'’.\\- ]{1,40}?)`
const TIME = `(?<time>\\d{1,2}[:1]\\d{2}(?:\\s?[AP]M)?)`
const SEP = `\\s*[·•.+>\\-]\\s*`
const BADGE = `[^\\p{L}\\p{N}]*(?:in\\s)?`
const TAIL = `(?:\\s+(?:[^\\p{L}\\s]\\S{0,4}|\\p{L}\\d\\S{0,3})){0,2}\\s*`
const TIME_FIRST = new RegExp(`^${BADGE}${TIME}${SEP}${BADGE}${NAME}${TAIL}$`, 'iu')
const NAME_FIRST = new RegExp(`^${BADGE}${NAME}${SEP}${TIME}${TAIL}$`, 'iu')
/** `Name10:36 ·`, without a space. */
const GLUED = new RegExp(`^${BADGE}${NAME}${TIME}\\s*[·•.>-]+${TAIL}$`, 'iu')
const MERGED = new RegExp(`^(?<before>.*\\S)\\s+${TIME}${SEP}${BADGE}${NAME}${TAIL}$`, 'iu')
const ANY_SEP = `\\s*[^\\p{L}\\p{N}\\s:]\\s*`
/** A name OCR could not read, beside the time. */
const GARBLED = new RegExp(`^${BADGE}(?<time>\\d{1,2}[:1.]?\\d{2})${ANY_SEP}(?<a>.+)$|^(?<b>.+?)${ANY_SEP}(?<time2>\\d{1,2}[:1.]?\\d{2})\\s*$`, 'iu')

/** Only a part of the name, stuck to the time. */
const GLUED_PART = /^[^\p{L}\p{N}]*(?<b>\p{L}[\p{L}'’.\- ]{2,40}?)(?<time2>\d{1,2}:\d{2})\s*[·•.+>-](?:\s+\S{1,4}){0,2}\s*$/u

const STATUS = /פעיל כעת|ניידים|(?:^|[^\p{L}])mobile\s*[·•.-]|לא מחובר|(?:^|[^\p{L}])active (?:now|.{1,12}ago)/iu
const COMPOSER = /לכתוב הודעה|write a message/i
const CHAT_UI = /^[^\p{L}]*(?:seen|נקרא|typing…?|מקלידה?)[^\p{L}]*$/iu
const EDITED = /\s*\((?:נערך|edited)\)/gi
const FILE = /^\S+(?: \S+){0,5}\.(?:pdf|docx?|xlsx?|pptx?|png|jpe?g|zip)$/i
const FILE_WORD = /^\S+\.(?:pdf|docx?|xlsx?|pptx?|png|jpe?g|zip)$/i
const SIZE = /(?:KB|MB|[קמ]["״'׳]?ב)\W*$|^.{0,2}$/i
const DELETED = /^(?:this message (?:has been|was) deleted\.?|ההודעה (?:הזו |הזאת |הזו )?נמחקה\.?)$/i
/** LinkedIn voice messages are at most a minute long. */
const VOICE = /^[^\p{L}\d]*(?:0:[0-5]\d|1:00)[^\p{L}\d]*$/u
const REACTION = /^[^\p{L}\p{N}]+\s*\d{1,2}$/u
const NEW = /^[^\p{L}]*(?:חדש|new)[^\p{L}]*$/iu
const DEGREE = '(?<degree>1st|2nd|3rd\\+?|ראשון|שני|שלישי\\+?)'
const PROFILE = [new RegExp(`^${BADGE}${DEGREE}${SEP}${BADGE}${NAME}${TAIL}$`, 'iu'), new RegExp(`^${BADGE}${NAME}${SEP}${DEGREE}[^\\p{L}]*$`, 'iu')]
/** An empty part of the screen this high, inside a conversation, is a photo. */
const PHOTO = 0.12
const DATE =
  /^(?:today|yesterday|(?:sun|mon|tues|wednes|thurs|fri|satur)day|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}(?:, \d{4})?|היום|אתמול|(?:יום )?(?:ראשון|שני|שלישי|רביעי|חמישי|שישי|שבת)|יום [א-ו]['׳]|\d{1,2} ב?(?:ינו|פבר|מרץ|אפר|מאי|יונ|יול|אוג|ספט|אוק|נוב|דצמ)\p{L}*['׳]?(?: \d{4})?)$/iu

export const isStatus = (text: string) => text.length <= 40 && STATUS.test(text)

const fixTime = (t: string) => (t.includes(':') ? t : /^\d{1,2}[1.]\d{2}(?:\D|$)/.test(t) && t.replace(/\D/g, '').length !== 4 ? t.replace(/[1.](?=\d{2}(?:\D|$))/, ':') : t.replace(/^(\d{1,2})\.?(\d{2})/, '$1:$2'))

interface Header {
  name: string
  time: string
}

function parse(re: RegExp, text: string): Header | null {
  const g = re.exec(text.replace(EDITED, ''))?.groups
  return g ? { name: g.name.trim(), time: fixTime(g.time) } : null
}

export const isComposer = (text: string) => text.length <= 40 && COMPOSER.test(text)
export const isChatDate = (text: string) => DATE.test(trimEdges(text))

/** Both orders, the more explicit one first. */
export const parseHeader = (text: string): Header | null => parse(TIME_FIRST, text) ?? parse(NAME_FIRST, text) ?? parse(GLUED, text)
export const looksLikeHeader = (text: string) => parseHeader(text) !== null

const alike = (a: string, b: string) => similarity(normalize(a), normalize(b))

/** The closest known name, also when icon junk got attached to it. */
function known(name: string, names: string[]): string | null {
  const tokens = name.split(/\s+/)
  let best: string | null = null
  let score = 0.8
  for (const n of names) {
    const size = n.split(/\s+/).length
    for (let i = 0; i + size <= tokens.length; i++) {
      if (tokens.length - size > 2) break
      const s = alike(tokens.slice(i, i + size).join(' '), n)
      if (s >= score) [best, score] = [n, s]
    }
  }
  return best
}

const isCentered = (x0: number, x1: number, page: OcrPage) => Math.abs((x0 + x1) / 2 - page.width / 2) < page.width * 0.08
const trimEdges = (s: string) => s.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}'׳]+$/gu, '')

interface Row {
  line: OcrLine
  text: string
  words: OcrWord[]
  x0: number
  x1: number
}

interface Screen {
  page: OcrPage
  rows: Row[]
  partner: string | null
  profile: Profile | null
  column: { left: number; right: number }
  rtl: boolean
}

/** The name in the top bar, without the icons around it. */
function partnerName(lines: OcrLine[]): string | null {
  const clean = (s: string) => s.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '').replace(/[^\p{L}'’"״׳.\- ]/gu, '').replace(/\s+/g, ' ').trim()
  const parts = lines.flatMap((l) => l.text.split(/\.{2,}|…|•{2,}|☆|\s\d+(?=\s)/)).map((p) => clean(p).replace(/\s+in$/i, '')).map((p) => cleanName(p) || p)
  const best = parts.sort((a, b) => b.length - a.length)[0] ?? ''
  return /\p{L}{2}/u.test(best) ? best : null
}

/** "1st · Name" and the headline, shown where a conversation begins. */
function readProfile(lines: OcrLine[]): { profile: Profile | null; name: string | null; end: number } {
  for (const [i, l] of lines.slice(0, 8).entries()) {
    const g = PROFILE.map((re) => re.exec(l.text)?.groups).find(Boolean)
    if (!g) {
      if (looksLikeHeader(l.text)) break
      continue
    }
    let end = i + 1
    const ends = (t: string) => looksLikeHeader(t) || DATE.test(t.trim()) || /^[^\p{L}]*\d{1,2}[:1]\d{2}[^\p{L}\d]|\d{1,2}:\d{2}[^\p{L}]*$/u.test(t)
    while (end < lines.length && end - i <= 4 && !ends(lines[end].text)) end++
    const headline = lines.slice(i + 1, end).map((h) => h.text).join(' ')
    const name = g.name.trim()
    return { profile: { name, degree: g.degree, headline }, name, end }
  }
  return { profile: null, name: null, end: 0 }
}

function readScreen(page: OcrPage): Screen {
  const crop = page.crop ?? { y0: 0, y1: page.height }
  const typical = median(page.lines.map((l) => l.lineHeight))
  const status = page.lines.findIndex((l) => l.bbox.y0 < page.height * TOP_BAR && isStatus(l.text))
  const composer = page.lines.findLastIndex((l) => (page.plain ? isComposer(l.text) : l.bbox.y0 > page.height * 0.25 && COMPOSER.test(l.text)))
  const partner = status < 0 ? null : partnerName(page.lines.slice(0, status))
  // The avatar, the badge and the top-bar icons can be read after the status line.
  const inside = page.lines.slice(status + 1, composer < 0 ? undefined : composer)

  /** Dates are small, and the only small text that is centered. */
  const isDate = (l: OcrLine) => isCentered(l.bbox.x0, l.bbox.x1, page) && DATE.test(trimEdges(l.text))
  const whole = (l: OcrLine) => l.bbox.y0 > crop.y0 + 2 && l.bbox.y1 < crop.y1 - 2 && (l.lineHeight >= typical * 0.65 || isDate(l))
  const all = inside.filter(whole)
  const { profile, name, end: bodyStart } = readProfile(all)
  const lines = all.slice(bodyStart)

  // Messages share one edge. Avatars are drawn beyond it, and read receipts at the far side.
  const xs = (f: (l: OcrLine) => number) => median(lines.map(f))
  const spread = (f: (l: OcrLine) => number) => median(lines.map((l) => Math.abs(f(l) - xs(f))))
  const start = (l: OcrLine) => l.bbox.x0
  const end = (l: OcrLine) => l.bbox.x1
  const rtl = spread(end) < spread(start) || (spread(end) === spread(start) && lines.some((l) => isRtlLine(l.words, page.width)))
  const edge = rtl ? xs(end) : xs(start)
  const margin = page.width * 0.015
  const outside = (w: OcrWord) => {
    const avatar = rtl ? w.bbox.x0 > edge + margin : w.bbox.x1 < edge - margin
    const receipt = rtl ? w.bbox.x1 < page.width * 0.07 : w.bbox.x0 > page.width * 0.93
    // The rim of the avatar is read as a dash that reaches over the edge. A typed dash stays inside it.
    const rim = /^[^\p{L}\p{N}]{1,2}$/u.test(w.text) && (rtl ? w.bbox.x1 > edge + margin : w.bbox.x0 < edge - margin)
    return avatar || rim || (receipt && w.text.length <= 3)
  }

  const rows = lines.flatMap((line): Row[] => {
    const words = line.words.filter((w) => !outside(w))
    // A Hebrew line never starts with a few unsure Latin capitals: they are an icon.
    if (words.length > 1 && isRtlLine(words.slice(1), page.width) && /^(?:[A-Z]{1,3}\.?|[^\p{L}\p{N}]{1,3})$/u.test(words[0].text) && words[0].confidence < 60) words.shift()
    // An emoji at the end of a line is read as symbols.
    while (!page.plain && words.length > 1 && /^[^\p{L}\p{N}]{1,3}$/u.test(words.at(-1)!.text) && /[^.,!?:;()"'…\-–+]/.test(words.at(-1)!.text)) words.pop()
    // Also as a stray Latin letter or two, on a Hebrew line.
    const last = words.at(-1)
    if (words.length > 1 && last && last.confidence < 80 && /^[A-Za-z]{1,2}[.,]$/.test(last.text) && isRtlLine(words.slice(0, -1), page.width)) words.pop()
    const text = words
      .map((w) => w.text)
      .join(' ')
      .replace(EDITED, '')
      .trim()
    if (!/[\p{L}\p{N}]/u.test(text) || CHAT_UI.test(text) || REACTION.test(text)) return []
    // A piece of an icon. Real short answers are read with confidence.
    if (text.length <= 2 && Math.max(...words.map((w) => w.confidence)) < 60) return []
    const x0 = Math.min(...words.map((w) => w.bbox.x0))
    const x1 = Math.max(...words.map((w) => w.bbox.x1))
    // The divider above the unread messages is drawn at the far side.
    if (NEW.test(text) && (rtl ? edge - x1 : x0 - edge) > page.width * 0.5) return []
    return [{ line, text: fixLinks(text), words, x0, x1 }]
  })
  const left = Math.min(...rows.map((r) => r.x0))
  const right = Math.max(...rows.map((r) => r.x1))
  const span = page.width * 0.7
  return { page, rows, partner: partner ?? name, profile, rtl, column: rtl ? { left: Math.min(left, edge - span), right: edge } : { left: edge, right: Math.max(right, edge + span) } }
}

export interface ChatPage {
  lines: Line[]
  profile: Profile | null
}

export interface ChatPages {
  pages: ChatPage[]
  me: string | null
  partner: string | null
}

/** Each page as message, header and date lines, with the names recognized across all of them. */
export function readChat(ocr: OcrPage[], myName: string): ChatPages {
  const screens = ocr.map(readScreen)
  const rows = screens.flatMap((s) => s.rows)
  const timeFirst = rows.filter((r) => parse(TIME_FIRST, r.text)).length
  const nameFirst = rows.filter((r) => parse(NAME_FIRST, r.text)).length
  // "ניפגש - 18:00" is a message, so only the order that this chat uses may introduce a name.
  const main = timeFirst >= nameFirst ? TIME_FIRST : NAME_FIRST
  const other = main === TIME_FIRST ? NAME_FIRST : TIME_FIRST

  // Names by frequency. A rare spelling of a frequent name is an OCR error.
  const counts = new Map<string, number>()
  for (const r of rows) {
    const name = (parse(main, r.text) ?? parse(GLUED, r.text))?.name
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  const partners = [...new Set(screens.map((s) => s.partner).filter((n) => n !== null))]
  const names: string[] = partners.slice(0, 1)
  if (myName.trim() && !known(myName.trim(), names)) names.push(myName.trim())
  for (const [name] of [...counts].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)) {
    if (!known(name, names)) names.push(name)
  }

  const garbled = (r: Row): Header | null => {
    const g = GLUED_PART.exec(r.text)?.groups ?? (r.line.plain || r.line.confidence < 90 ? GARBLED.exec(r.text)?.groups : undefined)
    const rest = (g?.a ?? g?.b ?? '').split(/\s+/)
    if (!g || rest.filter((t) => /\p{L}{2}/u.test(t)).length > 4) return null
    const name = names.find((n) => n.split(' ').some((p) => p.length >= 4 && rest.some((t) => alike(t, p) >= 0.8)))
    return name ? { name, time: fixTime(g.time ?? g.time2) } : null
  }

  const used = new Set<string>()
  const pages = screens.map(({ page, rows: own, profile, column, rtl }): ChatPage => {
    const lines: Line[] = []
    const gap = median(own.slice(1).map((r, i) => r.line.bbox.y0 - own[i].line.bbox.y0))
    const push = (r: Row, text: string, mark?: Line['mark']) => {
      const prev = lines.at(-1)
      lines.push({
        text,
        // A header must not match another one by the same person at a different time.
        norm: mark?.kind === 'header' ? `${normalize(mark.name)} ${mark.time.replace(':', '').repeat(10)}` : normalize(text),
        // A time without a colon is misread, so the other screenshot's header is better.
        confidence: r.line.confidence - (mark?.kind === 'header' && !/\d:\d/.test(r.text) ? 50 : 0),
        bullet: false,
        rtl,
        bbox: { ...r.line.bbox, x0: r.x0, x1: r.x1 },
        lineHeight: r.line.lineHeight,
        firstWidth: r.words[0].bbox.x1 - r.words[0].bbox.x0 + r.line.lineHeight * 0.4,
        ...column,
        breakBefore: prev !== undefined && r.line.bbox.y0 - prev.bbox.y0 > gap * 1.5,
        words: r.words,
        ...(r.line.plain && { plain: r.line.plain }),
        truncated: false,
        ...(mark && { mark }),
      })
    }
    const pushHeader = (r: Row, h: Header) => {
      used.add(h.name)
      push(r, `${h.name} · ${h.time}`, { kind: 'header', ...h })
    }

    const inset = (r: Row) => (rtl ? column.right - r.x1 : r.x0 - column.left) > page.width * 0.02
    const item = (r: Row, attachment: Attachment) => push(r, attachmentMark(attachment), { kind: 'item', attachment })
    for (const [i, r] of own.entries()) {
      const above = own[i - 1]
      if (above && r.line.bbox.y0 - above.line.bbox.y1 > page.height * PHOTO) {
        // Drawn between the two lines, so it has the place of the first one.
        item(above, { type: 'image' })
      }
      if (isCentered(r.x0, r.x1, page) && DATE.test(trimEdges(r.text))) {
        push(r, trimEdges(r.text), { kind: 'date' })
        continue
      }
      const full = parse(main, r.text) ?? parse(GLUED, r.text)
      const minor = parse(other, r.text)
      const name = full ? known(full.name, names) : minor && known(minor.name, names)
      if (name) {
        pushHeader(r, { name, time: (full ?? minor)!.time })
        continue
      }
      const broken = garbled(r)
      if (broken) {
        pushHeader(r, broken)
        continue
      }
      const glued = splitMerged(r.text, names)
      if (glued) {
        if (glued.before) push(r, glued.before)
        pushHeader(r, glued.header)
        continue
      }
      const domain = domainOf(r.text)
      if (FILE_WORD.test(r.text) || (inset(r) && FILE.test(r.text))) item(r, { type: 'file', name: r.text })
      else if (above && lines.at(-1)?.text.startsWith('[file: ') && SIZE.test(r.text) && r.text.length <= 24) {
        const size = /\d[\d.,]*\s*(?:KB|MB|[קמ]["״'׳]?ב)/i.exec(r.text)?.[0]
        const mark = lines.at(-1)!.mark
        if (size && mark?.kind === 'item') mark.attachment.size = size
      }
      else if (DELETED.test(r.text)) item(r, { type: 'deleted' })
      else if (VOICE.test(r.text)) item(r, { type: 'voice' })
      else if (domain && inset(r)) {
        // The title is inside the card too, above the domain.
        const title: string[] = []
        for (let k = i - 1; k >= 0 && lines.at(-1) && !lines.at(-1)!.mark && inset(own[k]) && !isLink(own[k].text); k--) {
          title.unshift(lines.pop()!.text)
        }
        if (title.length) item(r, { type: 'link', name: title.join(' '), domain })
        else push(r, r.text)
      } else push(r, r.text)
    }
    return { lines, profile }
  })

  const partner = names.find((n) => n === partners[0]) ?? null
  const others = [...used].filter((n) => n !== partner)
  // In a group only the user's own setting says who they are.
  const mine = myName.trim() ? known(myName.trim(), [...used].filter((n) => n !== partner)) : null
  // Both sides must have a header: a misread top bar, or a group's title, would make the other person "Me".
  const me = partner && used.has(partner) && others.length === 1 ? others[0] : mine
  return { pages, me, partner }
}

/** A header glued to the end of the previous message. Only for names that are already known. */
export function splitMerged(text: string, names: string[]): { before: string; header: Header } | null {
  const tidy = (s: string) => s.replace(/\s*[©®@]\s*$/, '').trim()
  const clean = text.replace(EDITED, '')
  const g = MERGED.exec(clean)?.groups
  const name = g && alikeOnly(g.name, names)
  if (g && name) return { before: tidy(g.before), header: { name, time: fixTime(g.time) } }
  for (const n of names) {
    const at = clean.lastIndexOf(n)
    const h = at > 0 ? parse(NAME_FIRST, clean.slice(at)) : null
    if (h && alikeOnly(h.name, [n])) return { before: tidy(clean.slice(0, at).replace(/\s+in\s+$/, '')), header: { name: n, time: h.time } }
  }
  return null
}

/** Stricter than `known`: inside a message there must be nothing but the name. */
const alikeOnly = (name: string, names: string[]) => names.find((n) => alike(name, n) >= 0.8) ?? null

/** One wrapped paragraph per item. Lines that were broken on purpose stay apart. */
function joinMessage(lines: Line[]): ChatLine[] {
  const out: ChatLine[] = []
  let short = 0 // deliberate breaks in a row
  let prev: Line | null = null
  for (const l of lines) {
    // Without positions a wrapped line looks like a new message, and messages must not run together.
    if (l.plain) {
      out.push({ text: l.text, ...(l.mark?.kind === 'item' && { attachment: l.mark.attachment }) })
      continue
    }
    if (prev && !prev.mark && !l.mark) {
      if (opensUrl(prev.text)) {
        out.at(-1)!.text += l.text
        prev = l
        continue
      }
    }
    if (prev && !l.breakBefore && !prev.mark && !l.mark) {
      const column = prev.right - prev.left
      const fill = (prev.bbox.x1 - prev.bbox.x0) / column
      const room = prev.rtl ? prev.bbox.x0 - prev.left : prev.right - prev.bbox.x1
      // After several short lines, a longer one is more likely another deliberate break.
      const likely = short < 2 && (fill >= 0.85 || (fill >= 0.6 && l.firstWidth > room))
      if (fill >= 0.9 || likely) {
        out.at(-1)!.text = glue(out.at(-1)!.text, l.text)
        prev = l
        short = 0
        continue
      }
      short++
    }
    out.push({ text: l.text, ...(l.mark?.kind === 'item' && { attachment: l.mark.attachment }) })
    prev = l
  }
  return out
}

/** The conversation, ready to be shown or written in one of the copy formats. */
export function buildChat(lines: (Line | null)[], me: string | null): ChatItem[] {
  const items: ChatItem[] = []
  const headers = lines.some((l) => l?.mark?.kind === 'header')
  let group: Line[] = []
  let sender = '?'
  let time = ''
  /** Before the first header nobody knows who writes. Without any header there is nothing else to show. */
  let started = !headers

  const flush = () => {
    // The rim of the avatar, beside the first line of a group. A typed list has more than one dash.
    if (group[0] && group.filter((l) => /^[-–] /.test(l.text)).length === 1) {
      group[0] = { ...group[0], text: group[0].text.replace(/^[-–] /, '') }
    }
    const messages = started ? joinMessage(group) : []
    group = []
    if (messages.length) items.push({ kind: 'message', sender, me: me !== null && sender === me, time, lines: messages })
  }

  for (const l of lines) {
    if (l && (!l.mark || l.mark.kind === 'item')) {
      group.push(l)
      continue
    }
    flush()
    if (l?.mark?.kind === 'header') {
      started = true
      sender = l.mark.name
      time = l.mark.time
    } else {
      // A skipped section before the first header is nothing the output would miss.
      if (l) items.push({ kind: 'date', text: l.text })
      else if (started) items.push({ kind: 'gap' })
      sender = '?'
      time = ''
    }
  }
  flush()
  return items
}
