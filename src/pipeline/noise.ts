import { hasContact } from './links.ts'
import type { OcrLine, OcrPage } from './types.ts'

/** LinkedIn buttons and labels. Add new ones here, in any language. */
const ACTIONS = [
  'like', 'comment', 'repost', 'send', 'share', 'save', 'apply', 'easy apply', 'follow', 'connect', 'message', 'more',
  'see more', 'see translation', 'reply', 'load more comments',
  'לייק', 'תגובה', 'פרסום מחדש', 'שליחה', 'שמירה', 'הגשת מועמדות', 'מעקב', 'לעקוב', 'התחברות', 'הודעה', 'עוד', 'ראו עוד',
  'הצגת תרגום', 'הצג תרגום', 'השב', 'להגיב', 'תגובה', 'חיפוש', 'see original', 'הצג מקור', 'promoted', 'מקודם', 'actively reviewing applicants',
  'הוספת תגובה', 'add a comment', 'most relevant', 'הרלוונטיות ביותר',
]
const TAB_BAR = ['home', 'my network', 'post', 'notifications', 'jobs', 'דף הבית', 'רשת', 'פרסום', 'התראות', 'משרות']
const DEGREES = ['1st', '2nd', '3rd', '3rd+', 'ראשון', 'שני', 'שלישי', 'שלישי+']
const CHAT_UI = ['active now', 'seen', 'typing', 'write a message', 'פעיל כעת', 'לא מחובר', 'נקרא', 'מקליד', 'מקלידה', 'לכתוב הודעה']
const JOB_EXTRAS = ['set alert for similar jobs', 'הגדרת התראה לעבודות דומות', 'כבוי', 'מופעל', 'תיאור המשרה הרצויה', 'show more', 'הצג עוד', 'הצג יותר']
const SOCIAL =
  /liked this|commented on this|reposted this|celebrates this|loves this|finds this insightful|(?:עשה|עשתה)\s*(?:לזה|\/)|הגיבה? על זה|הגיב\/ה על זה|פרסמה? מחדש|פרסם\/ה מחדש/i

const PHRASES = [...new Set([...ACTIONS, ...TAB_BAR, ...DEGREES, ...CHAT_UI, ...JOB_EXTRAS])]
const COUNTER = /^\d[\d,.]*\s*(?:reactions?|comments?|reposts?|תגובות|פרסומים מחדש)?$/i
const REACTIONS = /(?:^|\s)\d[\d,.]*\s*(?:reactions?|comments?|reposts?|תגובות|פרסומים מחדש)(?:$|\s)/i
const FOLLOWERS = /^\d[\d,.]*\s?[km]?\s*(?:followers|עוקבים)$/i
const TIME = /^(?:\d+[smhdw]|\d+\s*(?:min|hr|d|w|mo|yr)s?(?:\s*ago)?|\d+\s*(?:דקות|שעות|ימים|שבועות|חודשים)|active .{1,12}ago)$/i
const EDITED = /\s*[•·]?\s*(?:edited|נערך)$/i

const edges = (s: string) => s.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}+]+$/gu, '')
const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}+]+/u).filter((w) => /[\p{L}\p{N}]/u.test(w))

/** The phrases that make up the whole line, or null when there is other text in it. */
function decompose(text: string, list: string[]): string[] | null {
  const tokens = words(text)
  const found: string[] = []
  let junk = 0
  for (let i = 0; i < tokens.length; ) {
    let size = 0
    for (let n = Math.min(4, tokens.length - i); n > 0 && !size; n--) {
      if (list.includes(tokens.slice(i, i + n).join(' '))) size = n
    }
    if (size) found.push(tokens.slice(i, i + size).join(' '))
    // Icons between the buttons are read as single characters.
    else if (tokens[i].length === 1) junk++
    else return null
    i += size || 1
  }
  return found.length > 0 && junk <= (found.length > 1 ? found.length : 0) ? found : null
}

const isGarbage = (text: string) => {
  const chars = [...text.replace(/\s/g, '')]
  return chars.length < 2 || chars.filter((c) => !/[\p{L}\p{N}]/u.test(c)).length / chars.length > 0.6
}

export function isNoise(text: string): boolean {
  if (hasContact(text)) return false
  const t = edges(text)
  const timestamp = t.replace(EDITED, '')
  return isGarbage(text) || COUNTER.test(t) || FOLLOWERS.test(t) || timestamp === '' || TIME.test(timestamp) || decompose(text, PHRASES) !== null
}

/** A line above a post: "X liked this". */
export const isSocial = (text: string) => text.length <= 70 && SOCIAL.test(text)

export const isTranslation = (text: string) => /^(?:הצגת? (?:תרגום|מקור)|see (?:translation|original))$/i.test(edges(text))

/** The counters or the buttons under a post. */
export const isReactionsBar = (text: string) =>
  (text.length <= 50 && REACTIONS.test(text) && words(text).length <= 6) || (decompose(text, ACTIONS)?.length ?? 0) >= 2

/** The button under a comment. */
export const isReply = (text: string) => decompose(text.replace(/\d+/g, ' '), ACTIONS)?.some((p) => ['reply', 'השב', 'להגיב'].includes(p)) ?? false

/** The job's Apply button, alone or with Save beside it. */
export const isApplyBar = (text: string) =>
  decompose(text, ACTIONS)?.some((p) => ['apply', 'easy apply', 'הגשת מועמדות'].includes(p)) ?? false

/** Bars pinned to the bottom. The rest is filtered by each format, which needs some of these lines. */
export const isBottomBar = (l: OcrLine, p: OcrPage) =>
  l.bbox.y0 > p.height * 0.88 && isNoise(l.text) && !isTranslation(l.text)
