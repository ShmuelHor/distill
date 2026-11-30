/** Pure geometry and pixel math, shared by the browser and the Node fixture script. */

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface PreprocessOptions {
  autoCrop: boolean
  enhance: boolean
}

export const MAX_SIDE = 2500
export const MIN_WIDTH = 1000

/** [width, height, status bar px, home indicator px] */
const PRESETS: [number, number, number, number][] = [
  [1179, 2556, 177, 60],
  [1290, 2796, 177, 60],
  [1206, 2622, 186, 60],
  [1320, 2868, 186, 60],
  [1170, 2532, 141, 60],
  [1284, 2778, 141, 60],
]

export function cropRect(width: number, height: number, autoCrop: boolean): Rect {
  const full = { x: 0, y: 0, width, height }
  if (!autoCrop) return full
  const preset = PRESETS.find(([w, h]) => w === width && h === height)
  if (preset) return { ...full, y: preset[2], height: height - preset[2] - preset[3] }
  const ratio = height / width
  // Only full phone screens have a status bar; cropping other images would lose text.
  if (ratio < 1.9 || ratio > 2.4) return full
  const top = Math.round(height * 0.06)
  return { ...full, y: top, height: height - top - Math.round(height * 0.03) }
}

export function scaleFor(width: number, height: number): number {
  const longest = Math.max(width, height)
  if (longest > MAX_SIDE) return MAX_SIDE / longest
  if (width < MIN_WIDTH) return Math.min(2, MAX_SIDE / longest)
  return 1
}

/** Grayscale, invert when dark, then a mild contrast stretch. Mutates RGBA data. */
export function processPixels(data: Uint8ClampedArray, enhance: boolean): void {
  let sum = 0
  for (let i = 0; i < data.length; i += 4) {
    const g = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2])
    data[i] = g
    sum += g
  }
  const invert = sum / (data.length / 4) < 128
  const contrast = enhance ? 1.2 : 1
  for (let i = 0; i < data.length; i += 4) {
    const g = invert ? 255 - data[i] : data[i]
    const v = (g - 128) * contrast + 128
    data[i] = data[i + 1] = data[i + 2] = v
    data[i + 3] = 255
  }
}
