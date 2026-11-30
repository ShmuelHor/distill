const URL = /https?:\/\/|www\.|lnkd\.in|(?:^|\s)[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|ai|co|il|dev|app|me)(?=\/|$|[\s,;)]|\.(?:\s|$))/i
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/
const PHONE = /(?:^|[^\d])\+?\d(?:[-\s().]?\d){8,13}(?!\d)/
/** A word that is, or may be a part of, a phone number. */
export const PHONE_PART = /^\(?\+?\d[\d-]*\)?[.,;]?$/

export const isLink = (text: string) => URL.test(text) || EMAIL.test(text)
/** Links, emails and phone numbers are never noise and never change. */
export const hasContact = (text: string) => isLink(text) || PHONE.test(text)
/** Enough digits for a phone number, so a year or a range is not one. */
export const isPhone = (text: string) => /^\D*\d(?:\D?\D?\d){8,13}\D*$/.test(text) && !/\d[:/]\d/.test(text)

/** The line ends in the middle of a URL. */
export const opensUrl = (text: string) => /https?:\/\/$/i.test(text)

/** Only OCR damage: spaces inside the URL and the l of the LinkedIn shortener. */
export const fixLinks = (text: string) =>
  text
    .replace(/\b(https?)\s*:\s*\/\s*\/(?:\s*[-–·]\s*$|\s*)/gi, '$1://')
    .replace(/\bwww\s*\.\s*(?=[a-z0-9])/gi, 'www.')
    .replace(/(^|[^\p{L}\p{N}.])[Il1|]nkd\s?\.\s?[Il1|i]n(?=\/|$|\s)/giu, '$1lnkd.in')

/** A line that is only the domain of a link preview. */
export const domainOf = (text: string) =>
  /^[^\p{L}\p{N}]*((?:[a-z0-9-]+\.)+[a-z]{2,})(?:\s*[·•.-]\s*\d+\s*min read)?[^\p{L}\p{N}]*$/iu.exec(text)?.[1] ?? null

export interface TextPart {
  text: string
  href?: string
}

/** Splits a text at its links, emails and phone numbers. */
export function linkify(text: string): TextPart[] {
  const re = /(?<url>(?:https?:\/\/|www\.|lnkd\.in\/)[^\s<>"']+)|(?<email>[\w.+-]+@[\w-]+(?:\.[\w-]+)+)|(?<phone>(?<![\d./:])\+?\d(?:[- ]?\d){8,13}(?![\d/:]))/gi
  const parts: TextPart[] = []
  let end = 0
  for (const m of text.matchAll(re)) {
    const { url, email } = m.groups!
    // Punctuation at the end belongs to the sentence.
    const found = url ? m[0].replace(/[.,;:!?)\]]+$/, '') : m[0]
    if (m.index > end) parts.push({ text: text.slice(end, m.index) })
    const href = url
      ? /^https?:/i.test(found) ? found : `https://${found}`
      : email ? `mailto:${found}` : `tel:${found.replace(/[^\d+]/g, '')}`
    parts.push({ text: found, href })
    end = m.index + found.length
  }
  if (end < text.length) parts.push({ text: text.slice(end) })
  return parts
}
