import type { OcrLine } from '../pipeline/types.ts'
import type { Rect } from './pixels.ts'

/** Where a hanging bullet would be drawn: beside the line, on its reading-start side. */
export function bulletArea(line: OcrLine, rtl: boolean, pageWidth: number): Rect | null {
  const h = line.lineHeight
  const x0 = Math.max(0, rtl ? line.bbox.x1 + Math.round(h * 0.3) : line.bbox.x0 - Math.round(h * 3.5))
  const x1 = Math.min(pageWidth, rtl ? line.bbox.x1 + Math.round(h * 3.5) : line.bbox.x0 - Math.round(h * 0.3))
  const height = line.bbox.y1 - line.bbox.y0
  return x1 - x0 < h * 0.5 || height < 8 ? null : { x: x0, y: line.bbox.y0, width: x1 - x0, height }
}

/** True when the only ink in the area is one small, round, vertically centered dot. */
export function hasDot(rgba: Uint8ClampedArray, { width, height }: Rect, lineHeight: number): boolean {
  let x0 = width
  let x1 = -1
  let y0 = height
  let y1 = -1
  let ink = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4] > 150) continue
      ink++
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x)
      y0 = Math.min(y0, y)
      y1 = Math.max(y1, y)
    }
  }
  const w = x1 - x0 + 1
  const h = y1 - y0 + 1
  const ratio = w / h
  return (
    ink > 0 && x0 > 0 && x1 < width - 1 && y0 > 0 && y1 < height - 1 &&
    w >= lineHeight * 0.1 && w <= lineHeight * 0.6 && ratio > 0.6 && ratio < 1.7 && ink / (w * h) > 0.55 &&
    Math.abs((y0 + y1) / 2 - height / 2) < height * 0.25
  )
}
