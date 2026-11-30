import { readFileSync } from 'node:fs'
import type { OcrPage } from '../src/pipeline/types.ts'

/** Smallest edit distance between `needle` and any substring of `hay`. */
function substringDistance(needle: string, hay: string): number {
  let prev = new Array<number>(hay.length + 1).fill(0)
  for (let i = 1; i <= needle.length; i++) {
    const row = [i]
    for (let j = 1; j <= hay.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (needle[i - 1] === hay[j - 1] ? 0 : 1))
    }
    prev = row
  }
  return Math.min(...prev)
}

const clean = (s: string) => s.replace(/[…—–]/g, '-').replace(/[’׳]/g, "'").replace(/\s+/g, ' ').trim()

/** Drops the speaker label of chat transcripts. */
const norm = (s: string) => clean(s.replace(/^(?:Me|\?|\p{Lu}\p{L}+ \p{Lu}\p{L}+): /u, ''))

/** Long paragraphs are cut into pieces, because they can span two screenshots. */
function chunks(line: string): string[] {
  const words = line.split(' ')
  const out: string[] = []
  for (let i = 0; i < words.length; i += 8) out.push(words.slice(i, i + 8).join(' '))
  return out
}

/** Share of expected characters found, in order, in the OCR text, plus the lines below 95%. */
export function accuracy(expectedFile: string, pages: OcrPage[]) {
  return textAccuracy(expectedFile, pages.map((p) => p.lines.map((l) => l.text).join(' ')))
}

/** The same measure on any texts, such as the output of the pipeline. */
export function textAccuracy(expectedFile: string, texts: string[]) {
  const hays = texts.map(clean)
  const rows = readFileSync(expectedFile, 'utf8')
    .split('\n')
    .map((l) => norm(l))
    .filter((l) => l.length > 1)
    .flatMap(chunks)
    .map((line) => ({ line, errors: Math.min(...hays.map((h) => substringDistance(line, h))) }))
  const chars = rows.reduce((n, r) => n + r.line.length, 0)
  const errors = rows.reduce((n, r) => n + r.errors, 0)
  return { score: 1 - errors / chars, weak: rows.filter((r) => r.errors / r.line.length > 0.05) }
}
