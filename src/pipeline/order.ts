import type { Line } from './cleanPage.ts'
import { median, same } from './similarity.ts'

export interface Overlap {
  /** Matching lines. 0 means the pages don't connect. */
  count: number
  /** Where the run starts in A and in B. */
  a: number
  b: number
}

/** Cut lines at the meeting edges that OCR misread. */
const MAX_SKIP = 2
/** A single shared line proves a connection only when it is long enough to be unique. */
const MIN_SINGLE = 12

const NONE: Overlap = { count: 0, a: 0, b: 0 }

/** The longest run where a suffix of A matches a prefix of B. */
export function findOverlap(a: Line[], b: Line[]): Overlap {
  let best = NONE
  let bestScore = 0
  for (let skipA = 0; skipA <= MAX_SKIP; skipA++) {
    for (let skipB = 0; skipB <= MAX_SKIP; skipB++) {
      const endA = a.length - skipA
      for (let count = Math.min(endA, b.length - skipB); count > 0; count--) {
        // Fewer skipped lines win between runs of the same length.
        const score = count - (skipA + skipB) * 0.1
        if (score <= bestScore) break
        if (count === 1 && (skipA || skipB || b[0].norm.length < MIN_SINGLE)) break
        if (!runMatches(a, endA - count, b, skipB, count)) continue
        best = { count, a: endA - count, b: skipB }
        bestScore = score
        break
      }
    }
  }
  return best
}

function runMatches(a: Line[], ai: number, b: Line[], bi: number, count: number): boolean {
  const hit = (i: number) => {
    const [x, y] = [a[ai + i], b[bi + i]]
    if (x.norm === '') return false
    // A preview that ends with "…more", and the same line in full.
    if (x.truncated && y.norm.length > x.norm.length && same(x.norm, y.norm.slice(0, x.norm.length))) return true
    return same(x.norm, y.norm)
  }
  /** Inside a run, the time of a chat header may be misread. */
  const sameSender = (i: number) => {
    const [x, y] = [a[ai + i].mark, b[bi + i].mark]
    return x?.kind === 'header' && y?.kind === 'header' && x.name === y.name
  }
  if (!hit(0) || !hit(count - 1)) return false
  // In a long run an odd misread line doesn't break the match.
  let misses = Math.floor(count / 6)
  for (let i = 1; i < count - 1; i++) if (!hit(i) && !sameSender(i) && misses-- === 0) return false
  return true
}

/** A big title, or the top of a post or a chat. */
function looksLikeStart(lines: Line[]): boolean {
  const typical = median(lines.map((l) => l.lineHeight))
  return lines
    .slice(0, 5)
    .some((l) => l.lineHeight >= typical * 1.5 || /(?:^|\s)(?:לעקוב|פעיל כעת|follow|active now)(?:\s|$)/i.test(l.text))
}

export interface PageMeta {
  name: string
  lastModified: number
}

function compareMeta(a: PageMeta, b: PageMeta): number {
  const num = (m: PageMeta) => Number(/(\d+)(?!.*\d)/.exec(m.name.replace(/\.\w+$/, ''))?.[1] ?? NaN)
  const [x, y] = [num(a), num(b)]
  return (Number.isNaN(x) || Number.isNaN(y) ? 0 : x - y) || a.lastModified - b.lastModified
}

/** Indexes of the pages in reading order. */
export function findOrder(pages: Line[][], meta: PageMeta[]): number[] {
  const n = pages.length
  const overlap = pages.map((a, i) => pages.map((b, j) => (i === j ? 0 : findOverlap(a, b).count)))
  const unused = new Set([...meta.keys()].sort((i, j) => compareMeta(meta[i], meta[j]) || i - j))
  const order: number[] = []

  /** Pages that no unused page leads into, by a strong link if that is enough to decide. */
  const heads = (): number[] => {
    let list = [...unused]
    for (const min of [2, 1]) {
      const free = list.filter((j) => ![...unused].some((i) => overlap[i][j] >= min))
      if (free.length) list = free
    }
    return list
  }

  const take = (i: number) => {
    order.push(i)
    unused.delete(i)
  }

  while (order.length < n) {
    const current = order.at(-1)
    let next: number | undefined
    if (current !== undefined) {
      const best = Math.max(...[...unused].map((j) => overlap[current][j]))
      if (best > 0) next = [...unused].find((j) => overlap[current][j] === best)
    } else {
      const list = heads()
      next = list.find((i) => looksLikeStart(pages[i])) ?? list[0]
    }
    take(next ?? heads()[0])
  }
  return order
}

/** Every line of `a` is also in `b`, in the same order. */
export function isCovered(a: Line[], b: Line[]): boolean {
  if (a.length === 0 || a.length > b.length) return false
  for (let i = 0; i + a.length <= b.length; i++) if (runMatches(a, 0, b, i, a.length)) return true
  return false
}
