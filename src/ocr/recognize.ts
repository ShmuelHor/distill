import type { OcrLine, OcrPage, OcrWord } from '../pipeline/types.ts'
import { isRtlLine, orderWords, stripMarks } from '../pipeline/bidi.ts'
import { toOcrPage, type RawBlock } from '../pipeline/toPage.ts'
import { bulletArea, hasDot } from './bullets.ts'
import { cropRect, scaleFor, type Rect } from './pixels.ts'

/** Small outlined chips are only readable at a lower resolution. */
const GAP_SCALE = 0.6
const GAP_MIN_CONFIDENCE = 60

/** Lines below this are read again on their own, which helps short lines and names. */
const RETRY_CONFIDENCE = 75

/** "IX" for "אני": a Hebrew word read as a few Latin letters. */
const JUNK_SCALE = 2
const JUNK_CONFIDENCE = 90
/** What a real Latin word gets when it is read as Hebrew is far below this. */
const HEBREW_CONFIDENCE = 75

/** How an image is read: the whole page, or one word in Hebrew only. */
export type Mode = 'page' | 'hebrewWord'

const count = (s: string, re: RegExp) => s.match(re)?.length ?? 0

/** Words of 1–3 Latin letters that may be Hebrew. */
function findJunk(lines: OcrLine[], typical: number): { line: OcrLine; word: OcrWord }[] {
  const hebrewPage = lines.filter((l) => count(l.text, /[א-ת]/g) >= 2).length > lines.length / 2
  return lines.flatMap((line) => {
    if (line.lineHeight < typical * 0.6) return []
    const hebrew = count(line.text, /[א-ת]/g)
    const latin = count(line.text, /[A-Za-z]/g)
    // Either inside a line with real Hebrew text, or all there is in a line of a Hebrew page.
    if (!(hebrew >= 6 && (hebrew >= latin * 1.5 || hebrewPage)) && !(hebrew === 0 && latin <= 6 && hebrewPage && line.words.every((w) => count(w.text, /[A-Za-z]/g) <= 3))) return []
    return line.words
      .filter((w) => w.confidence < JUNK_CONFIDENCE && /^[^\p{L}\p{N}]?[A-Za-z]{1,3}[^\p{L}\p{N}]?$/u.test(w.text))
      .map((word) => ({ line, word }))
  })
}

/** Confidence of the real words; icons and bullets say nothing about the text. */
function wordConfidence(line: OcrLine): number {
  const words = line.words.filter((w) => /\p{L}{2}/u.test(w.text))
  return words.length ? words.reduce((n, w) => n + w.confidence, 0) / words.length : 0
}

/** Empty vertical bands between the recognized lines, where text may have been missed. */
export function findGaps(lines: OcrLine[], area: Rect, minHeight: number): Rect[] {
  const gaps: Rect[] = []
  let y = area.y
  const bands = lines.map((l) => [l.bbox.y0, l.bbox.y1]).sort((a, b) => a[0] - b[0])
  for (const [top, bottom] of [...bands, [area.y + area.height, area.y + area.height]]) {
    if (top - y >= minHeight) gaps.push({ ...area, y, height: top - y })
    y = Math.max(y, bottom)
  }
  return gaps
}

/**
 * Shared by the browser and the fixture script. `render` draws a processed part of the
 * image at a scale, and `recognize` runs Tesseract on it.
 */
export async function recognizePage<T>(
  width: number,
  height: number,
  autoCrop: boolean,
  render: (rect: Rect, scale: number) => T | Promise<T>,
  recognize: (image: T, mode: Mode) => Promise<RawBlock[]>,
  /** Processed pixels (RGBA) of a part of the image, at its original size. */
  pixels: (rect: Rect) => Uint8ClampedArray,
): Promise<OcrPage> {
  const area = cropRect(width, height, autoCrop)
  const scale = scaleFor(area.width, area.height)
  const run = async (r: Rect, s: number) =>
    toOcrPage(await recognize(await render(r, s), 'page'), { width, height, offsetX: r.x, offsetY: r.y, scale: s })

  const page = await run(area, scale)
  for (const gap of findGaps(page.lines, area, width * 0.1)) {
    const extra = await run(gap, scale * GAP_SCALE)
    page.lines.push(...extra.lines.filter((l) => l.confidence >= GAP_MIN_CONFIDENCE && /[\p{L}]{2}/u.test(l.text)))
  }
  const heights = page.lines.map((l) => l.lineHeight).sort((a, b) => a - b)
  const typical = heights[Math.floor(heights.length / 2)]
  for (const [i, line] of page.lines.entries()) {
    const before = wordConfidence(line)
    // Half-cut lines have no letters to read, and big text is graphics.
    if (before === 0 || before >= RETRY_CONFIDENCE || line.lineHeight < typical * 0.6 || line.lineHeight > typical * 1.6) continue
    const y = Math.max(area.y, line.bbox.y0 - Math.round(typical * 0.4))
    const height = Math.min(area.y + area.height, line.bbox.y1 + Math.round(typical * 0.4)) - y
    const again = (await run({ ...area, y, height }, scale * GAP_SCALE)).lines.filter((l) => wordConfidence(l) > 0)
    const letters = (l: OcrLine) => l.text.match(/\p{L}/gu)?.length ?? 0
    // A link is never Hebrew, however sure the second reading is.
    if (/^[A-Za-z0-9:./?=&_%-]+\/[A-Za-z0-9:./?=&_%-]+$/.test(line.text) && again.some((l) => /[א-ת]/.test(l.text))) continue
    if (again.length === 1 && wordConfidence(again[0]) > before + 5 && letters(again[0]) >= letters(line) * 0.6) page.lines[i] = again[0]
  }
  for (const { line, word } of findJunk(page.lines, typical)) {
    const { x0, x1 } = word.bbox
    const padX = Math.round(line.lineHeight * 0.25)
    const padY = Math.round(line.lineHeight * 0.35)
    const x = Math.max(0, x0 - padX)
    const y = Math.max(area.y, line.bbox.y0 - padY)
    const rect = { x, y, width: Math.min(width, x1 + padX) - x, height: Math.min(area.y + area.height, line.bbox.y1 + padY) - y }
    const blocks = await recognize(await render(rect, JUNK_SCALE), 'hebrewWord')
    const found = blocks.flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)))
    let text = stripMarks(found[0]?.text ?? '').trim()
    const confidence = Math.round(found[0]?.confidence ?? 0)
    if (found.length !== 1 || !/^[א-ת]{2,}[.,!?:]?$/.test(text) || confidence < HEBREW_CONFIDENCE || confidence <= word.confidence) continue
    // Punctuation moved here from the left edge of a Latin run goes back there.
    const mark = /[.,;:!?]$/.exec(word.text)?.[0]
    if (mark && !/[.,;:!?]$/.test(text)) {
      const ltr = [...line.words].sort((a, b) => a.bbox.x0 - b.bbox.x0)
      let i = ltr.indexOf(word)
      while (i > 0 && /[A-Za-z]/.test(ltr[i - 1].text)) i--
      if (ltr[i] === word) text += mark
      else ltr[i].text = mark + ltr[i].text
    }
    const words = line.words.map((w) => (w === word ? Object.assign(w, { text, confidence }) : w))
    line.words = orderWords(words, isRtlLine(words, width))
    line.text = line.words.map((w) => w.text).join(' ')
  }
  page.lines.sort((a, b) => a.bbox.y0 - b.bbox.y0)
  for (const line of page.lines) {
    const rect = bulletArea(line, isRtlLine(line.words, width), width)
    if (rect && hasDot(pixels(rect), rect, line.lineHeight)) line.bullet = true
  }
  page.crop = { y0: area.y, y1: area.y + area.height }
  return page
}
