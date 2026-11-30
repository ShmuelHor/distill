import { isRtlLine, orderWords, stripMarks } from './bidi.ts'
import { fixBullet, fixVav, fixWord } from './fixes.ts'
import type { Bbox, OcrLine, OcrPage } from './types.ts'

/** The part of Tesseract's output that we use. */
export interface RawWord {
  text: string
  confidence: number
  bbox: Bbox
  symbols: { bbox: Bbox }[]
}

export interface RawLine {
  confidence: number
  bbox: Bbox
  words: RawWord[]
}

export interface RawBlock {
  paragraphs: { lines: RawLine[] }[]
}

/** How the OCR input was cut from the original image. */
export interface Mapping {
  width: number
  height: number
  offsetX: number
  offsetY: number
  scale: number
}

export function toOcrPage(blocks: RawBlock[], map: Mapping): OcrPage {
  const back = (b: Bbox): Bbox => ({
    x0: Math.round(b.x0 / map.scale + map.offsetX),
    y0: Math.round(b.y0 / map.scale + map.offsetY),
    x1: Math.round(b.x1 / map.scale + map.offsetX),
    y1: Math.round(b.y1 / map.scale + map.offsetY),
  })

  const lines: OcrLine[] = []
  for (const raw of blocks.flatMap((b) => b.paragraphs.flatMap((p) => p.lines))) {
    const charWidth = new Map<object, number>()
    const words = raw.words
      .map((w) => {
        const word = { text: stripMarks(w.text).trim(), bbox: back(w.bbox), confidence: Math.round(w.confidence) }
        const last = w.symbols.at(-1)
        if (last) charWidth.set(word, (last.bbox.x1 - last.bbox.x0) / map.scale)
        return word
      })
      .filter((w) => w.text !== '')
    if (words.length === 0) continue

    const rtl = isRtlLine(words, map.width)
    const corrected = words.map((w) => ({ ...w, text: fixWord(w, rtl, charWidth.get(w)) }))
    const fixed = orderWords(rtl ? fixVav(corrected) : corrected, rtl)
    const heights = words.map((w) => w.bbox.y1 - w.bbox.y0).sort((a, b) => a - b)
    lines.push({
      text: fixBullet(fixed.map((w) => w.text).join(' ')),
      bbox: back(raw.bbox),
      confidence: Math.round(raw.confidence),
      lineHeight: heights[Math.floor(heights.length / 2)],
      words: fixed,
    })
  }
  // Tesseract's block order can differ from the visual order.
  lines.sort((a, b) => a.bbox.y0 - b.bbox.y0)
  return { width: map.width, height: map.height, lines }
}
