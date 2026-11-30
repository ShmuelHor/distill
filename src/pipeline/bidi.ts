import { isPhone, PHONE_PART } from './links.ts'
import type { OcrWord } from './types.ts'

const HEB = /[֐-׿]/g
const LATIN = /[A-Za-zÀ-ɏ]/g
const MARKS = /[‎‏؜‪-‮⁦-⁩]/g

/** Removes the invisible direction marks Tesseract adds. */
export const stripMarks = (s: string) => s.replace(MARKS, '')

const count = (s: string, re: RegExp) => s.match(re)?.length ?? 0

/** A Latin word with a Hebrew prefix drawn at its right edge. */
const PREFIXED = /^(.*[A-Za-z].*)-([בוהלמכש])$/

type Kind = 'R' | 'L' | 'EN' | 'N'

function kindOf(text: string): Kind {
  if (PREFIXED.test(text)) return 'L'
  if (count(text, HEB)) return 'R'
  if (count(text, LATIN)) return 'L'
  return /\d/.test(text) ? 'EN' : 'N'
}

export function isRtlLine(words: OcrWord[], pageWidth: number): boolean {
  const text = words.map((w) => w.text).join('')
  const heb = count(text, HEB)
  const latin = count(text, LATIN)
  if (heb === 0) return false
  if (heb >= latin) return true
  if (heb / (heb + latin) < 0.1) return false
  // Mixed line with more Latin letters: trust the alignment, and prefer RTL when unclear.
  const left = Math.min(...words.map((w) => w.bbox.x0))
  const right = pageWidth - Math.max(...words.map((w) => w.bbox.x1))
  return left + pageWidth * 0.02 >= right
}

/** Rebuilds the logical reading order of one line from the word positions. */
export function orderWords(words: OcrWord[], rtl: boolean): OcrWord[] {
  const ltr = [...words].sort((a, b) => a.bbox.x0 - b.bbox.x0)
  if (!rtl) return ltr

  // Split left to right into runs. A run starts at a Latin word and keeps its Latin
  // words and numbers; punctuation joins only when it sits between them.
  const runs: OcrWord[][] = []
  for (let i = 0; i < ltr.length; i++) {
    // A phone number with spaces is one left-to-right run.
    let last = i
    while (last + 1 < ltr.length && PHONE_PART.test(ltr[last + 1].text)) last++
    if (last > i && PHONE_PART.test(ltr[i].text) && isPhone(ltr.slice(i, last + 1).map((w) => w.text).join(' '))) {
      runs.push(ltr.slice(i, last + 1))
      i = last
      continue
    }
    if (kindOf(ltr[i].text) !== 'L') {
      runs.push([ltr[i]])
      continue
    }
    let end = i
    for (let j = i + 1; j < ltr.length && !PREFIXED.test(ltr[end].text); j++) {
      const k = kindOf(ltr[j].text)
      if (k === 'R') break
      if (k !== 'N') end = j
    }
    const run = ltr.slice(i, end + 1)
    const prefixed = PREFIXED.exec(ltr[end].text)
    if (prefixed) {
      run[run.length - 1] = { ...run[run.length - 1], text: prefixed[1] }
      run[0] = { ...run[0], text: `${prefixed[2]}-${run[0].text}` }
    }
    // Sentence punctuation after a Latin run is drawn at its left edge.
    const mark = rtl && /^([.,;:!?])([A-Za-z].*)$/.exec(run[0].text)
    if (mark && !/^\.(?:net|env|js|ts|py)\b/i.test(run[0].text)) {
      run[0] = { ...run[0], text: mark[2] }
      const last = run.length - 1
      run[last] = { ...run[last], text: run[last].text + mark[1] }
    }
    runs.push(run)
    i = end
  }
  return runs.reverse().flat()
}
