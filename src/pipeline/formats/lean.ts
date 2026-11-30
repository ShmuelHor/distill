import type { Block } from '../join.ts'

const INTRO =
  /^(?:who we are|about us|about the company|אודות החברה|what we do|our story|why join us|מי אנחנו|על החברה|קצת עלינו)\s*[:?!]?$/i
const LEGAL =
  /equal opportunity|not exhaustive|does not constitute a contract|reasonable accommodation|applicable law|שוויון הזדמנויות|המשרה מיועדת לנשים וגברים כאחד/i

const MAX_LEGAL = 300

/** Ending an intro section too early only keeps more text, so this is generous. */
function isHeading(b: Block): boolean {
  if (b.text.startsWith('- ')) return false
  if (INTRO.test(b.text)) return true
  const words = b.text.split(/\s+/).length
  return words <= 8 && (/[:?]$/.test(b.text) || (words <= 6 && b.breakBefore && !/[.!,;]$/.test(b.text)))
}

/** Drops company marketing and legal paragraphs from a job description. */
export function lean(blocks: Block[], plain = false): Block[] {
  let intro = false
  const out: Block[] = []
  for (const b of blocks) {
    if (b.gap) intro = false
    else if (isHeading(b)) intro = INTRO.test(b.text)
    if (plain && !b.gap) {
      // Without positions a requirement or the next heading may be glued to this block, so only surely legal sentences go.
      const kept = b.text.split(/(?<=[.!?])\s+/).filter((s) => b.text.startsWith('- ') || s.length > MAX_LEGAL || !LEGAL.test(s))
      if (!isHeading(b) && b.text.endsWith(':')) intro = false
      if (!intro && kept.length) out.push({ ...b, text: kept.join(' ') })
    } else if (!intro && (b.gap || !LEGAL.test(b.text))) out.push(b)
  }
  return out
}
