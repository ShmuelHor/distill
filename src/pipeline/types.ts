export interface Bbox {
  x0: number
  y0: number
  x1: number
  y1: number
}

export interface OcrWord {
  text: string
  bbox: Bbox
  confidence: number
}

/** One line in logical reading order. Coordinates are pixels of the original image. */
export interface OcrLine {
  text: string
  bbox: Bbox
  confidence: number
  /** Typical word height, more stable than the bbox height. */
  lineHeight: number
  words: OcrWord[]
  /** A hanging bullet dot is drawn beside the line. */
  bullet?: true
  /** The line came as plain text. `starts`: it never continues the line above. */
  plain?: { starts: boolean }
}

export interface OcrPage {
  width: number
  height: number
  /** The part that was read, without the status bar and home indicator. */
  crop?: { y0: number; y1: number }
  lines: OcrLine[]
  /** Pasted text. The positions mean nothing but the order. */
  plain?: true
}
