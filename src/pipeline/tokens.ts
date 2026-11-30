/** Rough estimates. The UI marks them with ≈. */
export function textTokens(text: string): number {
  const latin = text.match(/[A-Za-zÀ-ɏ0-9]/g)?.length ?? 0
  const hebrew = text.match(/[֐-׿]/g)?.length ?? 0
  return Math.round(latin / 4 + hebrew / 2)
}

export function imageTokens(width: number, height: number): number {
  const s = Math.min(1, 1568 / Math.max(width, height))
  return Math.min(1600, Math.round((width * s * height * s) / 750))
}

/** Percent saved against sending the images, never below 0. */
export function savedPercent(tokens: number, images: { width: number; height: number }[]): number {
  const total = images.reduce((n, i) => n + imageTokens(i.width, i.height), 0)
  return total ? Math.max(0, Math.round((1 - tokens / total) * 100)) : 0
}
