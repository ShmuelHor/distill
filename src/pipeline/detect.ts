import { isStatus, TOP_BAR, looksLikeHeader } from './formats/chat.ts'
import { isAbout, isPeople } from './formats/job.ts'
import { isApplyBar } from './noise.ts'
import { looksLikePost } from './formats/post.ts'
import type { OcrPage } from './types.ts'

export type ContentType = 'post' | 'job' | 'chat'

/** What a screen surely is, or null when it could be the middle of anything. */
export function strongType(page: OcrPage): ContentType | null {
  const type = detect([page])
  return type !== 'post' || looksLikePost(page.lines) ? type : null
}

export function detect(pages: OcrPage[]): ContentType {
  const some = (test: (text: string, y: number) => boolean) =>
    pages.some((p) => p.lines.some((l) => test(l.text, l.bbox.y0 / p.height)))
  // The button is at the bottom of a job page. Elsewhere the same words are ordinary text.
  if (some((text, y) => isAbout(text) || isPeople(text) || (y > 0.8 && isApplyBar(text)))) return 'job'
  const headers = pages.reduce((n, p) => n + p.lines.filter((l) => looksLikeHeader(l.text)).length, 0)
  return headers >= 2 || some((text, y) => y < TOP_BAR && isStatus(text)) ? 'chat' : 'post'
}
