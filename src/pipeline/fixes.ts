import { isLink, isPhone } from './links.ts'
import type { OcrWord } from './types.ts'

/** Small, safe corrections for glyphs Tesseract confuses in mixed Hebrew/English text. */
export function fixWord(word: OcrWord, rtl: boolean, lastCharWidth?: number): string {
  let t = word.text
  if (isLink(t) || isPhone(t)) return t.replace(/^([.,;!?])(\d.*)$/, rtl ? '$2$1' : '$&').replace(/^(https?:\/\/)?[I|1]nkd\.in/, '$1lnkd.in')
  if (/^Al(?=$|[^A-Za-z])/.test(t)) t = 'AI' + t.slice(2)
  t = t.replace(/^(https?:\/\/)[I|]nkd\.in/, '$1lnkd.in')
  if (!rtl) return t
  if (t === 'וא') return 'AI'
  // Sentence punctuation after a number is drawn at its left edge in RTL text.
  t = t.replace(/^([.,;!?])(\d.*)$/, '$2$1')
  // A Hebrew prefix before a Latin run ("ב-Node.js, React") is drawn at the right edge of
  // the run ("Node.js, React-ב") and is often read as a Latin glyph ("React-1").
  // A narrow glyph is ו, a wide one is ב. `orderWords` then moves it to the run's start.
  const m = /^([A-Za-z][\w.+#]*)-([17Il|])$/.exec(t)
  if (!m || lastCharWidth === undefined) return t
  const narrow = lastCharWidth < (word.bbox.y1 - word.bbox.y0) * 0.4
  return `${m[1]}-${m[2] === '7' ? 'ל' : narrow ? 'ו' : 'ב'}`
}

/**
 * A lone ו between two Latin words is read as "|". A real bar is taller than the letters.
 * Only for lines that are written right to left.
 */
export function fixVav(words: OcrWord[]): OcrWord[] {
  const height = (w: OcrWord) => w.bbox.y1 - w.bbox.y0
  const letters = words.filter((w) => /\p{L}{2}/u.test(w.text)).map(height)
  const ltr = [...words].sort((a, b) => a.bbox.x0 - b.bbox.x0)
  const latin = (w?: OcrWord) => w !== undefined && /[A-Za-z]{2}/.test(w.text)
  return words.map((w) => {
    const i = ltr.indexOf(w)
    const isVav = /^[|Il]$/.test(w.text) && latin(ltr[i - 1]) && latin(ltr[i + 1]) && height(w) <= Math.min(...letters) * 1.1
    return isVav ? { ...w, text: 'ו' } : w
  })
}

/** A lone bullet glyph at the start of a line is often misread. */
export function fixBullet(text: string): string {
  return text.replace(/^[-–—+:.•·*] (?=\S)/, '- ')
}
