/** Levenshtein similarity, 0 to 1. Stops early (returns 0) when it can't reach `min`. */
export function similarity(a: string, b: string, min = 0): number {
  if (a === b) return 1
  const longest = Math.max(a.length, b.length)
  const limit = longest * (1 - min)
  if (Math.abs(a.length - b.length) > limit) return 0
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    let best = i
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      best = Math.min(best, row[j])
    }
    if (best > limit) return 0
    prev = row
  }
  return 1 - prev[b.length] / longest
}

/** The form used for matching only, never for output. */
export const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')

export const same = (a: string, b: string, min = 0.85) => similarity(a, b, min) >= min

export const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0
