import { stripMarks } from './bidi.ts'
import { isChatDate, isComposer, isStatus, looksLikeHeader, parseHeader } from './formats/chat.ts'
import { startsItem } from './join.ts'
import { normalize, same, similarity } from './similarity.ts'
import type { OcrLine, OcrPage } from './types.ts'

/** The lines have no real positions, so they are stacked in one column. */
const WIDTH = 1000
const HEIGHT = 2500
const LEFT = 50
const STEP = 50
const LINE = 34

/** Lines at the end of a screen that may come between an overlap and its repetition. */
const MAX_TAIL = 6
const MIN_SINGLE = 20
const MIN_RUN = 15
/** A long run is a repetition wherever it is. A short one only where two screens meet. */
const MIN_FAR = 80

interface Raw {
  text: string
  norm: string
  /** A blank line comes before it. */
  blank: boolean
}

function toRaw(text: string): Raw[] {
  const out: Raw[] = []
  let blank = false
  for (const row of text.split(/\r\n|[\n\r\u2028\u2029]/)) {
    const t = stripMarks(row).replace(/[\s\u00a0]+/g, ' ').trim()
    if (!t) blank = true
    else {
      const h = parseHeader(t)
      // A header must not match another one by the same person at a different time.
      const norm = h ? `${normalize(h.name)} ${h.time.replace(':', '').repeat(10)}` : normalize(t)
      out.push({ text: t, norm, blank: blank && out.length > 0 })
      blank = false
    }
  }
  return out
}

/** A chat screen ends with the message box, and the next one opens with the name and the status. */
function splitScreens(lines: Raw[]): Raw[][] {
  const pages: Raw[][] = [[]]
  for (let i = 0; i < lines.length; i++) {
    pages.at(-1)!.push(lines[i])
    if (!isComposer(lines[i].text)) continue
    const bar = lines.slice(i + 1, i + 7).findIndex((l) => isStatus(l.text))
    if (bar >= 0) pages.push([])
  }
  return pages.filter((p) => p.length > 0)
}

const matches = (a: Raw, b: Raw) => a.norm !== '' && same(a.norm, b.norm)

/** Removes the lines that two screens of one text share. Only lines with a copy are dropped. */
function dropRepeats(lines: Raw[]): Raw[] {
  const out: Raw[] = []
  const pinned: Raw[] = []
  for (let i = 0; i < lines.length; ) {
    let best = { at: 0, count: 0 }
    for (let at = 0; at < out.length; at++) {
      let count = 0
      while (at + count < out.length && i + count < lines.length && matches(out[at + count], lines[i + count])) count++
      if (count === 0 || count < best.count) continue
      const run = lines.slice(i, i + count)
      const chars = run.reduce((n, l) => n + l.norm.length, 0)
      const near = out.length - at - count <= MAX_TAIL
      const single = count === 1 && near && chars >= MIN_SINGLE
      const several = count >= 2 && chars >= (near ? MIN_RUN : MIN_FAR)
      if (single || several) best = { at, count }
    }
    if (best.count === 0) {
      out.push(lines[i++])
      continue
    }
    const end = best.at + best.count
    const next = lines[i + best.count]
    if (next && out.length - end <= MAX_TAIL) {
      // A line the bottom of the screen cut, and a title pinned to its top.
      const tail = out.splice(end).filter((l, k) => {
        const cut = k === 0 && !matches(l, next) && similarity(l.norm, next.norm) >= 0.4
        // The first screen that shows the pinned title can be recognized only by the next ones.
        const pin = l.norm.length >= 12 && !looksLikeHeader(l.text) && [...out, ...pinned, ...lines.slice(i)].some((o) => matches(o, l))
        if (pin) pinned.push(l)
        return !cut && !pin
      })
      out.push(...tail)
    }
    i += best.count
  }
  return out
}

function toPage(lines: Raw[]): OcrPage {
  return {
    width: WIDTH,
    height: HEIGHT,
    // A long text goes on below the screen.
    crop: { y0: 0, y1: Number.MAX_SAFE_INTEGER },
    plain: true,
    lines: lines.map(({ text, blank }, i): OcrLine => {
      const bbox = { x0: LEFT, x1: WIDTH - LEFT, y0: (i + 1) * STEP, y1: (i + 1) * STEP + LINE }
      const words = text.split(' ').map((t) => ({ text: t, bbox, confidence: 100 }))
      const starts = blank || startsItem(text) || looksLikeHeader(text) || isChatDate(text)
      return { text, bbox, confidence: 100, lineHeight: LINE, words, plain: { starts } }
    }),
  }
}

/** Text without positions, such as what Live Text reads, as pages for the pipeline. */
export const textToPages = (text: string): OcrPage[] => splitScreens(toRaw(text)).map((p) => toPage(dropRepeats(p)))
