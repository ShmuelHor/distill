import { opensUrl } from './links.ts'
import type { Line } from './cleanPage.ts'

export interface Block {
  text: string
  /** A blank line comes before it. */
  breakBefore: boolean
  /** The `[…]` mark of a skipped section. */
  gap?: true
}

export const GAP = '[…]'

const BULLET = /^(?:[•·▪◦*]\s*|[-–] )(?=\S)/
/** How OCR reads a bullet dot. Only trusted on a line where the rest starts a sentence. */
const MISREAD_BULLET = /^(?:[«.]|e(?= [A-Z])) (?=\S)/

export /** A number, or an emoji, at the start of a list item. The bracket of an RTL number is mirrored. */
const MARKED = /^(?:\d{1,2}[.)(]\s+|(?![©®™])\p{Extended_Pictographic}[\uFE0F\u200D\p{Extended_Pictographic}]*\s*)(?=\S)/u

/** The text opens a list item. */
export const startsItem = (text: string) => MARKED.test(text) || BULLET.test(text)

/** Without positions: the line above was not finished, and this one opens nothing new. A heading ends with a colon. */
export const flows = (prev: Line, next: Line) => !next.plain?.starts && !next.text.endsWith(':') && !/[.:?!]$/.test(prev.text)

const isBullet = (l: Line) => l.bullet || MARKED.test(l.text) || BULLET.test(l.text) || MISREAD_BULLET.test(l.text)

export function body(l: Line): string {
  return l.text
    .replace(BULLET, '')
    .replace(MARKED, '')
    .replace(MISREAD_BULLET, '')
    .replace(/^[^\p{L}\p{N}\s]{1,3}\s+(?=\S)/u, '')
}

/** The line filled its column, so the text goes on in the next line. */
function wrapped(l: Line, next: Line): boolean {
  // A title and the text under it are never one paragraph.
  if (Math.max(l.lineHeight, next.lineHeight) > Math.min(l.lineHeight, next.lineHeight) * 1.4) return false
  const room = l.rtl ? l.bbox.x0 - l.left : l.right - l.bbox.x1
  const column = l.rtl ? l.bbox.x1 - l.left : l.right - l.bbox.x0
  const width = l.bbox.x1 - l.bbox.x0
  if (width >= column * 0.85) return true
  // Also when the next word would not have fit: a long word leaves more space. Only in real text.
  return width >= column * 0.6 && next.firstWidth > room - l.lineHeight * 0.5
}

export const glue = (a: string, b: string) => (/\p{L}-$|\/$/u.test(a) ? a + b : `${a} ${b}`)

/** Joins wrapped lines. `null` in the input is a skipped section. */
export function joinLines(lines: (Line | null)[]): Block[] {
  const blocks: Block[] = []
  let prev: Line | null = null
  let item: Line | null = null
  let breaks = 0 // deliberate line breaks in a row
  for (const line of lines) {
    if (line === null) {
      blocks.push({ text: GAP, breakBefore: true, gap: true })
      prev = item = null
      continue
    }
    const last = blocks.at(-1)
    const bullet = isBullet(line)
    if (last && prev && opensUrl(prev.text)) {
      last.text += line.text
      prev = line
      continue
    }
    if (last && prev && !bullet && !line.breakBefore) {
      if (line.plain && flows(prev, line)) {
        last.text = glue(last.text, line.text)
        prev = line
        continue
      }
      const inItem: boolean = item !== null && continues(item, line)
      const ended = /[.!?]$/.test(prev.text)
      // A short heading, or one more line of a list that was typed without bullets.
      const apart = item === null && ended && ((/:$/.test(line.text) && line.text.split(' ').length <= 3) || breaks >= 3)
      if (!line.plain && ((!apart && wrapped(prev, line) && (!item || inItem)) || inItem)) {
        last.text = glue(last.text, line.text)
        prev = line
        breaks = 0
        continue
      }
      breaks++
    } else breaks = 0
    const text = body(line)
    blocks.push({ text: bullet ? `- ${text}` : text, breakBefore: line.breakBefore || (last?.gap ?? false) })
    item = bullet ? line : null
    prev = line
  }
  return blocks
}

/** The line belongs to the bullet item: same hanging indent, or deeper than a printed bullet. */
function continues(item: Line, line: Line): boolean {
  const tolerance = item.lineHeight * 0.5
  const indent = item.rtl ? item.bbox.x1 - line.bbox.x1 : line.bbox.x0 - item.bbox.x0
  return item.bullet ? Math.abs(indent) <= tolerance : indent > tolerance
}

export function render(blocks: Block[]): string {
  return blocks.map((b, i) => (i > 0 && b.breakBefore ? '\n' : '') + b.text).join('\n')
}

/** A blank line around every section, for the readable format: before a heading, and after a list. */
export function spaced(blocks: Block[]): Block[] {
  const bullet = (b: Block | undefined) => b?.text.startsWith('- ') ?? false
  return blocks.map((b, i) => {
    const heading = !bullet(b) && b.text.endsWith(':') && b.text.length <= 60
    return { ...b, breakBefore: b.breakBefore || b.gap === true || heading || (bullet(blocks[i - 1]) && !bullet(b)) }
  })
}
