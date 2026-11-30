import type { Line } from './cleanPage.ts'
import type { Block } from './join.ts'
import { findOverlap, isCovered } from './order.ts'
import { normalize, same } from './similarity.ts'

export interface Merged {
  /** `null` marks a skipped section. */
  lines: (Line | null)[]
  /** Pages that added nothing. */
  duplicates: Set<number>
  /** Pages with something missing before them. */
  gaps: Set<number>
}

const better = (a: Line, b: Line): Line => {
  const pick = b.norm.length > a.norm.length + 1 || (b.norm.length >= a.norm.length && b.confidence > a.confidence) ? b : a
  return { ...pick, breakBefore: a.breakBefore || b.breakBefore, bullet: a.bullet || b.bullet }
}

/** Appends each page without the lines that overlap what is already there. */
export function merge(pages: Line[][]): Merged {
  const lines: (Line | null)[] = []
  const duplicates = new Set<number>()
  const gaps = new Set<number>()
  let last: Line[] = [] // what was added since the last gap

  pages.forEach((page, i) => {
    if (page.length === 0) return
    if (isCovered(page, last)) {
      duplicates.add(i)
      return
    }
    const o = findOverlap(last, page)
    if (o.count > 0) {
      const fresh = page.slice(o.b + o.count)
      if (fresh.length === 0) {
        duplicates.add(i)
        return
      }
      // Unmatched lines after the run are cut lines that this page shows in full.
      const run = last.slice(o.a, o.a + o.count).map((l, k) => better(l, page[o.b + k]))
      const kept = last.slice(0, o.a)
      lines.length -= last.length
      last = [...kept, ...run, ...fresh]
      lines.push(...last)
    } else {
      if (lines.length > 0) {
        lines.push(null)
        gaps.add(i)
      }
      last = [...page]
      lines.push(...last)
    }
  })
  return { lines, duplicates, gaps }
}

const MIN_WORDS = 6

/** Keeps each long paragraph once, at its first position. */
export function dedupeBlocks(blocks: Block[]): Block[] {
  const norms = blocks.map((b) => normalize(b.text))
  const long = norms.map((n, i) => !blocks[i].gap && n.split(' ').length >= MIN_WORDS)
  const out = blocks.map((b): Block | null => ({ ...b }))
  for (let i = 0; i < blocks.length; i++) {
    if (!out[i] || !long[i]) continue
    for (let j = i + 1; j < blocks.length; j++) {
      if (!out[j] || !long[j]) continue
      const preview = norms[j].length > norms[i].length && same(norms[i], norms[j].slice(0, norms[i].length), 0.9)
      if (!preview && !same(norms[i], norms[j], 0.9)) continue
      if (preview) {
        // A truncated preview, with the full text later on.
        out[i]!.text = blocks[j].text
        norms[i] = norms[j]
      }
      const next = out[j + 1]
      if (next && out[j]!.breakBefore) next.breakBefore = true
      out[j] = null
    }
  }
  return out.filter((b) => b !== null).filter((b, i, all) => !b.gap || (i + 1 < all.length && !all[i + 1].gap))
}
