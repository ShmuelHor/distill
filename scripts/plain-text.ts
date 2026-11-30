import type { OcrPage } from '../src/pipeline/types.ts'

/**
 * What the Shortcut would copy for these pages: the lines in reading order, joined with new lines.
 * A dot that OCR found beside a line becomes a typed bullet, because Live Text usually reads it.
 */
export const toPlainText = (pages: OcrPage[], bullets = true): string =>
  pages.map((p) => p.lines.map((l) => (l.bullet && bullets ? `• ${l.text}` : l.text)).join('\n')).join('\n')
