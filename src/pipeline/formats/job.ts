import type { Line } from '../cleanPage.ts'
import { GAP, joinLines, type Block } from '../join.ts'
import { hasContact } from '../links.ts'
import { isNoise } from '../noise.ts'
import { median, normalize, same } from '../similarity.ts'
import { cleanName, person, trimJunk } from './people.ts'

const heading = (...phrases: string[]) => (text: string) => phrases.some((p) => same(normalize(text), p, 0.85))

export const isAbout = heading('אודות העבודה', 'about the job')
export const isPeople = heading('אנשים שאפשר לפנות אליהם', 'people you can reach out to', 'להכיר את הצוות המגייס', 'meet the hiring team')
const isDescription = heading('description', 'תיאור המשרה')
const isCompany = heading('about the company', 'אודות החברה')

const STOP =
  /^(?:הגדרת התראה לעבודות דומות|set alert for similar jobs|הצגת השוואה בינך|see how you compare|how you match|איך את[הם]? מתאי|משרות דומות|similar jobs|more jobs|premium\P{L}*$|\d+ סך הכל)/iu
const isStop = (text: string) => STOP.test(text.replace(/^[^\p{L}]+/u, '')) || /^\D{0,3}\d+\s+סך הכל/.test(text) || /^[^\p{L}]*premium[^\p{L}]*$/iu.test(text)

const CHIPS =
  /hybrid|remote|on-site|full-time|part-time|contract|internship|temporary|entry level|associate|mid-senior level|director|executive|היברידי[ת]?|עבודה מרחוק|מרחוק|באתר העבודה|משרה מלאה|משרה חלקית|התמחות|זמני|חוזה/gi
const OWN_LINE = /^(?:קודם על ידי|promoted by|תגובות מנוהלות|responses managed)/i
const CLOSED = /no longer accepting applications|כבר לא מקבלת מועמדויות/i
const DROP = /^(?:promoted|מקודם|actively (?:reviewing|hiring).*|show more|הצג עוד)$/i
const NETWORK = /^(.+?)\s+(?:\d+\s+)?(?:ואנשים אחרים|and\s+(?:\d+\s+)?other(?:s| people))(?:\s|$)/i

/** Separators are read as different dots and dashes, and "לפני" beside a number as "197". */
const meta = (text: string) =>
  trimEnd(text)
    // A dash between two amounts is a salary range.
    .replace(/(?<![\d$€₪][KkM]?)\s[.·•\-–+>](?=\s)|\s[.·•\-–+>](?=\s[^\d$€₪])/g, ' ·')
    .replace(/(^|\s)1{0,2}97(?=\s+\d+\s+(?:דקות|שעות|ימים|שבועות|חודשים))/g, '$1לפני')
    .split(' · ')
    .filter((s) => !DROP.test(s.trim()))
    .join(' · ')
const trimEnd = (text: string) => text.replace(/\s+[.·•\-–+>]$/, '')

/** Only the chips, when nothing but icon junk is around them. */
function chipsOf(text: string): string[] | null {
  const found = text.match(CHIPS)
  return found && !/[\p{L}]{2}/u.test(text.replace(CHIPS, ' ')) ? found : null
}

function header(all: Line[]): Block[] {
  const clean = all.filter((l) => chipsOf(l.text) || (!isNoise(l.text) && !DROP.test(l.text.trim())))
  // The outline of a chip can make it look taller than the title.
  const big = Math.max(0, ...clean.filter((l) => !chipsOf(l.text)).map((l) => l.lineHeight))
  const plain = clean.length > 2 && clean[0].plain !== undefined
  if (!plain && (clean.length < 2 || big < median(clean.map((l) => l.lineHeight)) * 1.3)) return joinLines(clean)
  // Without sizes the title is the line under the company.
  const first = plain ? 1 : clean.findIndex((l) => l.lineHeight >= big * 0.8 && !chipsOf(l.text))
  if (first < 0) return joinLines(clean)
  let end = first + 1
  while (!plain && end < clean.length && clean[end].lineHeight >= big * 0.8 && !chipsOf(clean[end].text)) end++

  const block = (text: string): Block => ({ text, breakBefore: false })
  const out = clean.slice(0, first).map((l) => block(l.text))
  out.push(block(trimJunk(clean.slice(first, end).map((l) => l.text).join(' '))))

  const chips: string[] = []
  let prev: Line | null = null
  let premium = false
  for (const l of clean.slice(end)) {
    if (isStop(l.text)) premium = true
    // A Premium card between the header and the description.
    if (premium && !CLOSED.test(l.text) && !hasContact(l.text)) continue
    const found = chipsOf(l.text)
    const text = meta(l.text)
    if (found) chips.push(...found)
    else if (text) {
      const gap = prev ? l.bbox.y0 - prev.bbox.y0 : 0
      const goesOn = prev && gap <= prev.lineHeight * 1.8 && !OWN_LINE.test(l.text) && !CLOSED.test(l.text) && !CLOSED.test(prev.text)
      if (goesOn && !hasContact(l.text)) out.at(-1)!.text += /people clicked|אנשים לחצו/.test(text) ? ` · ${text}` : ` ${text}`
      else out.push(block(text))
      prev = l
    }
  }
  if (chips.length) out.push(block([...new Set(chips)].join(' · ')))
  for (const b of out) b.text = b.text.replace(/ ·(?: ·)+/g, ' ·')
  return out
}

/** The sub-heading, then one line per person. */
function contacts(lines: (Line | null)[]): Block[] {
  const out: Block[] = []
  // Without any degree, the first line of the card is the name.
  const bare = !lines.some((l) => l && (person(l.text) || NETWORK.test(l.text)))
  let current: 'none' | 'person' | 'group' = 'none'
  for (const l of lines) {
    if (l === null) {
      out.push({ text: GAP, breakBefore: true, gap: true })
      current = 'none'
      continue
    }
    const found = person(l.text)
    const network = NETWORK.exec(l.text)
    if (isPeople(l.text)) {
      out.push({ text: l.text, breakBefore: out.length === 0 })
      current = 'none'
    } else if (network && cleanName(network[1])) {
      out.push({ text: `- ${cleanName(network[1])} and others in your network`, breakBefore: false })
      current = 'group'
    } else if (found) {
      out.push({ text: `- ${trimJunk(found.name)} (${found.degree})`, breakBefore: false })
      current = 'person'
    } else if (current !== 'group' && !isNoise(l.text)) {
      const text = trimJunk(l.text)
      const last = out.at(-1)
      if (current === 'person' && last) last.text += last.text.includes(' — ') ? ` ${text}` : ` — ${text}`
      else {
        out.push({ text: bare ? `- ${text}` : text, breakBefore: false })
        if (bare) current = 'person'
      }
    }
  }
  return out
}

export interface Job {
  top: Block[]
  /** The only part lean mode cuts inside. */
  description: Block[]
  /** The "About the company" card. Lean mode drops it. */
  company: Block[]
  cutOff: boolean
}

type Part = 'header' | 'people' | 'about' | 'company' | 'stop'

export function formatJob(lines: (Line | null)[], cleanNoise: boolean): Job {
  const cutOff = (part: (Line | null)[]) => part.findLast((l) => l !== null && !isNoise(l.text))?.truncated ?? false
  if (!cleanNoise) return { top: [], description: joinLines(lines), company: [], cutOff: cutOff(lines) }

  // A "Description" heading opens the text only when "About the job" doesn't.
  const starts = lines.some((l) => l && isAbout(l.text)) ? isAbout : isDescription
  const partOf = (text: string): Part | null =>
    isPeople(text) ? 'people' : starts(text) ? 'about' : isCompany(text) ? 'company' : null
  const opens = lines.findIndex((l) => l && partOf(l.text) && !isCompany(l.text))
  const parts: { part: Part; title: Line | null; lines: (Line | null)[] }[] = [
    { part: opens > 0 ? 'header' : 'about', title: null, lines: [] },
  ]
  for (const l of lines) {
    const last = parts.at(-1)!
    const next = l ? partOf(l.text) : null
    // The sub-heading of the contacts, and a company's own heading inside the description.
    const inside = (next === 'people' && last.part === 'people') || (next === 'company' && last.part === 'about' && !parts.some((p) => p.part === 'stop') && l!.lineHeight < last.lines.reduce((m, x) => Math.max(m, x?.lineHeight ?? 0), 0))
    if (l && next && !inside) parts.push({ part: next, title: l, lines: next === 'people' ? [l] : [] })
    else if (l && last.part !== 'header' && isStop(l.text)) parts.push({ part: 'stop', title: l, lines: [] })
    else if (last.part !== 'stop') last.lines.push(l)
  }

  const job: Job = { top: [], description: [], company: [], cutOff: false }
  for (const p of parts) {
    const text = p.lines.filter((l) => l === null || !isNoise(l.text))
    if (p.part === 'header') {
      const head = p.lines.filter((l) => l !== null)
      job.top.push(...(head.length === p.lines.length ? header(head) : joinLines(text)))
    } else if (p.part === 'people') {
      const blocks = contacts(p.lines)
      if (blocks[0]) blocks[0].breakBefore = true
      job.top.push(...blocks)
    } else if (p.part === 'about') {
      const blocks = joinLines(text)
      if (p.title) job.top.push({ text: p.title.text, breakBefore: true })
      if (p.title && blocks[0]) blocks[0].breakBefore = false
      job.description.push(...blocks)
      job.cutOff = cutOff(p.lines) || job.cutOff
    } else if (p.part === 'company') {
      job.company.push({ text: p.title!.text, breakBefore: true }, ...joinLines(text))
    }
  }
  return job
}
