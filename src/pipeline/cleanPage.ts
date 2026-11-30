import { isRtlLine } from './bidi.ts'
import type { Attachment } from './formats/chatView.ts'
import { fixLinks } from './links.ts'
import { isBottomBar } from './noise.ts'
import { median, normalize, same } from './similarity.ts'
import type { OcrLine, OcrPage } from './types.ts'

/** A line that survived the cleanup, with what the next stages need from its page. */
export interface Line {
  text: string
  norm: string
  confidence: number
  bullet: boolean
  rtl: boolean
  bbox: OcrLine['bbox']
  lineHeight: number
  /** Width of the first word, with the space before it. */
  firstWidth: number
  /** The page's text column. */
  left: number
  right: number
  /** A vertical gap above it starts a new paragraph. */
  breakBefore: boolean
  words: OcrLine['words']
  /** It ended with "…more". */
  truncated: boolean
  plain?: OcrLine['plain']
  /** A chat line that is not a message. */
  mark?: { kind: 'header'; name: string; time: string } | { kind: 'date' } | { kind: 'item'; attachment: Attachment }
}

const STICKY_ZONE = 0.2
const STICKY_Y = 0.03
const EDGE = 2
const MIN_COLUMN = 0.7
const MARKER = /\s*(?:…|\.{2,3})\s*(?:ראו עוד|עוד|see more|more)\s*$/i

export const stripTruncation = (text: string) => text.replace(MARKER, '')

/** Also when "more" was read as a few unsure characters. */
function cutMarker(l: OcrLine): string {
  const last = l.words.at(-1)
  const unsure = last && last.confidence < 70 && /^[\p{L}\p{N}]{1,4}$/u.test(last.text)
  return stripTruncation(unsure ? l.text.replace(/(…|\.{2,3})\s*[\p{L}\p{N}]{1,4}$/u, '… more') : l.text)
}

/** Same text at the same height of the screen. */
function samePlace(a: OcrLine, pa: OcrPage, b: OcrLine, pb: OcrPage): boolean {
  const ya = (a.bbox.y0 + a.bbox.y1) / 2 / pa.height
  const yb = (b.bbox.y0 + b.bbox.y1) / 2 / pb.height
  return Math.abs(ya - yb) <= STICKY_Y && same(normalize(a.text), normalize(b.text))
}

/** The same screen captured twice. It must not take part in the sticky detection. */
export function sameScreen(a: OcrPage, b: OcrPage): boolean {
  const [short, long] = a.lines.length < b.lines.length ? [a, b] : [b, a]
  if (long.lines.length === 0) return false
  const matches = short.lines.filter((l) => long.lines.some((o) => samePlace(l, short, o, long))).length
  return matches / long.lines.length >= 0.8
}

/** `pages` must not contain the same screen twice. */
export function findSticky(pages: OcrPage[]): Set<OcrLine> {
  const inZone = (l: OcrLine, p: OcrPage) => l.bbox.y0 < p.height * STICKY_ZONE || l.bbox.y1 > p.height * (1 - STICKY_ZONE)
  return new Set(
    pages.flatMap((p) =>
      p.lines.filter(
        (l) =>
          inZone(l, p) &&
          normalize(l.text) !== '' &&
          pages.some((q) => q !== p && q.lines.some((o) => inZone(o, q) && samePlace(l, p, o, q))),
      ),
    ),
  )
}

export function cleanPage(page: OcrPage, sticky: Set<OcrLine> = new Set(), cleanNoise = false): Line[] {
  const crop = page.crop ?? { y0: 0, y1: page.height }
  const typical = median(page.lines.map((l) => l.lineHeight))
  const kept = page.lines.filter(
    (l) =>
      !sticky.has(l) &&
      !(cleanNoise && !page.plain && isBottomBar(l, page)) &&
      l.bbox.y0 > crop.y0 + EDGE &&
      l.bbox.y1 < crop.y1 - EDGE &&
      l.lineHeight >= typical * 0.6,
  )
  const gaps = kept.slice(1).map((l, i) => l.bbox.y0 - kept[i].bbox.y0)
  // On pages with few lines most gaps are between blocks, so the line height caps the spacing.
  const spacing = Math.min(median(gaps), median(kept.map((l) => l.lineHeight)) * 2)
  const x0 = Math.min(...kept.map((l) => l.bbox.x0))
  const x1 = Math.max(...kept.map((l) => l.bbox.x1))
  // When every line is short, the widest one says nothing about the column.
  const left = Math.min(x0, x1 - page.width * MIN_COLUMN)
  const right = Math.max(x1, x0 + page.width * MIN_COLUMN)
  const rtl = kept.map((l) => isRtlLine(l.words, page.width))
  // An English line inside a Hebrew text is aligned like the rest.
  const mostlyRtl = rtl.filter(Boolean).length > kept.length / 2

  return kept
    .map((l, i): Line => {
      const cut = cutMarker(l)
      const text = fixLinks(cut)
      return {
        text,
        words: l.words,
        ...(l.plain && { plain: l.plain }),
        truncated: cut !== l.text,
        norm: normalize(text),
        confidence: l.confidence,
        bullet: l.bullet === true,
        rtl: rtl[i] || (mostlyRtl && l.bbox.x0 - left > right - l.bbox.x1 + page.width * 0.1),
        bbox: l.bbox,
        lineHeight: l.lineHeight,
        firstWidth: l.words[0].bbox.x1 - l.words[0].bbox.x0 + l.lineHeight * 0.5,
        left,
        right,
        breakBefore: !page.plain && i > 0 && gaps[i - 1] > spacing * 1.5,
      }
    })
    .filter((l) => l.text !== '')
}
