import type { Line } from '../cleanPage.ts'
import { joinLines, type Block } from '../join.ts'
import { domainOf, hasContact } from '../links.ts'
import { isNoise, isReactionsBar, isReply, isSocial, isTranslation } from '../noise.ts'
import { median } from '../similarity.ts'
import { cleanName, person, trimJunk } from './people.ts'

export interface PostOptions {
  cleanNoise: boolean
  stripHashtags: boolean
  includeMediaText: boolean
}

const UNIT = "(?:דק['׳]?|דקות|שעות|ימים|שבועות|חודשים|שנים|[smhdw]|min|hr|mo|yr)"
const AGE = new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:\\d+\\s?${UNIT}|(?:דקה|שעה|יום|שבוע|חודש|שנה)(?: אחת| אחד)?|יומיים|שעתיים|שבועיים|חודשיים|שנתיים)(?=$|[\\s•·.\\-–])`, 'iu')
const PROMOTED = /^[^\p{L}]*(?:promoted|מקודם|ממומן)[^\p{L}]*$/iu
const FOLLOW = /(?:^|\s)\+?\s?(?:לעקוב|מעקב|follow|following|connect)(?=\s|$)/i
const DEGREE = /(?:^|\s)[·•.\-–]\s?(?:1st|2nd|3rd\+?|ראשון|שני|שלישי\+?)(?=\s|$)|(?:^|\s)(?:1st|2nd|3rd\+?|ראשון|שני|שלישי\+?)\s[·•.\-–](?=\s|$)/i
const FOLLOWERS = /^\D{0,3}\d[\d,.]*\s?[km]?\s*(?:followers|עוקבים)/i
const GRAPHIC = 1.6

const POLL_END = /^(.*\p{L}.*?)\s+(\d{1,3})\s?%$/u
const POLL_START = /^(\d{1,3})\s?%\s+(.*\p{L}.*)$/u
const VOTES = /^\D{0,3}\d[\d,.]*\s*(?:votes?|הצבעות|מצביעים)(?:\s|$)/i
const DOCUMENT = /^(?:(.*\p{L}.*?)\s*[·•.\-–]\s*)?\d+\s*(?:pages?|עמודים|דפים)[^\p{L}]*$/iu
const VIDEO = /^[^\p{L}\d]*\d{1,2}:\d{2}(?:\s*\/\s*\d{1,2}:\d{2})?[^\p{L}\d]*$/u

const letters = (text: string) => text.match(/\p{L}/gu)?.length ?? 0
const isAge = (text: string) => PROMOTED.test(text) || (AGE.test(text) && letters(text) <= 14)
const isAuthor = (text: string) => !isSocial(text) && letters(text) <= 60 && (FOLLOW.test(text) || DEGREE.test(text))
/** A misread age: a short line with a number and the globe icon. */
const isBadAge = (l: Line, author: Line) =>
  (l.confidence < 75 || l.lineHeight <= author.lineHeight * 0.75) && /\d/.test(l.text) && letters(l.text) <= 8 && l.bbox.x1 - l.bbox.x0 < (l.right - l.left) * 0.35

interface Author {
  text: string
  /** Index of the first body line. */
  start: number
}

/** The author block, when it begins exactly at `at`. */
function authorAt(lines: (Line | null)[], at: number): Author | null {
  const first = lines[at]
  if (!first || isNoise(first.text) || isSocial(first.text)) return null
  const marked = isAuthor(first.text)
  for (let i = at + 1; i <= at + 4 && lines[i]; i++) {
    if (isAge(lines[i]!.text) || (marked && isBadAge(lines[i]!, first))) {
      const name = cleanName(first.text.replace(FOLLOW, ' ').replace(DEGREE, ' '))
      const headline = lines
        .slice(at + 1, i)
        .map((l) => l!.text.replace(/(?:\.{2,}|…).*$/, '…'))
        .filter((t) => !FOLLOWERS.test(t) && !isNoise(t))
        .map(trimJunk)
        .join(' ')
      return name ? { text: [name, headline].filter(Boolean).join(' — '), start: i + 1 } : null
    }
    if (isAuthor(lines[i]!.text)) return null
  }
  return null
}

/** The author at the top of a post. Anything above it is the LinkedIn bar. */
function findAuthor(lines: (Line | null)[]): Author | null {
  const top = lines.slice(0, 8)
  for (const [i, l] of top.entries()) {
    if (!l || !isAuthor(l.text)) continue
    const full = authorAt(lines, i)
    if (full) return full
    // Without the age, the Follow button alone can still be the author line.
    const name = FOLLOW.test(l.text) ? cleanName(l.text.replace(FOLLOW, ' ').replace(DEGREE, ' ')) : ''
    if (name) return { text: name, start: i + 1 }
  }
  // A page has no degree: the two lines above the age are the name and the follower count.
  const age = top.findIndex((l, i) => i > 0 && i <= 5 && l && isAge(l.text))
  for (let i = Math.max(0, age - 2); i < age; i++) {
    const l = lines[i]
    const full = l && l.confidence >= 60 && l.text.split(/\s+/).length <= 8 ? authorAt(lines, i) : null
    if (full) return full
  }
  return null
}

/** OCR reads # as א in a Hebrew hashtag, and may misread one of several. */
function isHashtags(l: Line): boolean {
  const tokens = l.text.split(/\s+/)
  if (hasContact(l.text)) return false
  const like = tokens.filter((t) => /^[#א]\S/.test(t)).length
  if (!l.text.includes('#')) return like === tokens.length && like >= 4 && tokens.every((t) => t.length >= 4)
  const unsure = new Set(l.words.filter((w) => w.confidence < 80).map((w) => w.text))
  return like === tokens.length || (like >= 2 && like >= tokens.length / 2 && tokens.every((t) => /^[#א]\S/.test(t) || unsure.has(t)))
}

/** A misread line between lines of hashtags. */
const isNearHashtags = (l: Line, around: (Line | null | undefined)[]) =>
  (l.text.match(/#\S/g)?.length ?? 0) >= 2 && l.text.startsWith('#') && around.some((n) => n && isHashtags(n))

/** The posts of a feed screenshot. A comment section stays with its post. */
function split(lines: (Line | null)[]): (Line | null)[][] {
  const posts: (Line | null)[][] = [[]]
  let ended = false // a bar or a translation link closed the post
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    const current = posts.at(-1)!
    // After the counters, names belong to comments when a Reply button follows.
    if (ended && l && person(l.text) && !FOLLOW.test(l.text) && lines.slice(i, i + 8).some((n) => n && isReply(n.text))) {
      current.push(...lines.slice(i))
      break
    }
    const fresh = l && (isSocial(l.text) || (ended && isAuthor(l.text) && authorAt(lines, i) && !isInset(current, l)))
    // The social line and the author under it start one post, not two.
    if (fresh && current.some((c) => c && !isSocial(c.text))) {
      posts.push([])
      ended = false
    }
    posts.at(-1)!.push(l)
    if (l && (isReactionsBar(l.text) || isTranslation(l.text))) ended = true
  }
  return posts
}

/** Inside the frame of an embedded post. */
function isInset(around: (Line | null)[], l: Line): boolean {
  const edge = median(around.filter((x) => x !== null).map((x) => (l.rtl ? x.bbox.x1 : x.bbox.x0)))
  return Math.abs(l.rtl ? edge - l.bbox.x1 : l.bbox.x0 - edge) > (l.right - l.left) * 0.02
}

/** One line for each card under the text, without the text inside it. */
function media(lines: (Line | null)[]): Block[] {
  const out: Block[] = []
  const add = (text: string) => out.push({ text, breakBefore: out.length === 0 })
  for (const [i, l] of lines.entries()) {
    if (!l) break
    const doc = DOCUMENT.exec(l.text)
    const domain = domainOf(l.text)
    const above = lines[i - 1]
    const title = above && !isTranslation(above.text) && !isNoise(above.text) ? above : null
    const second = title && !title.breakBefore ? lines[i - 2] : null
    if (doc) add(`[document: ${doc[1] ?? title?.text ?? ''}]`)
    else if (domain && title) {
      const long = second && Math.abs(second.lineHeight - title.lineHeight) <= title.lineHeight * 0.2 && !isTranslation(second.text) && !isNoise(second.text)
      add(`[link: ${long ? `${second.text} ` : ''}${title.text} — ${domain}]`)
    } else if (VIDEO.test(l.text)) add('[video]')
  }
  return out
}

function comments(lines: (Line | null)[]): Block[] {
  const out: Block[] = []
  let name = ''
  let body: Line[] = []
  const flush = () => {
    const text = body.filter((l) => !isAge(l.text))
    // The first line is the headline, unless it is all there is.
    const own = text.length > 1 ? text.slice(1) : text
    if (name && own.length) out.push({ text: `- ${name}: ${own.map((l) => l.text).join(' ')}`, breakBefore: false })
    name = ''
    body = []
  }
  for (const l of lines) {
    if (!l) continue
    const found = person(l.text.replace(new RegExp(`\\s+\\d+\\s?${UNIT}[^\\p{L}]*$`, 'iu'), ''))
    if (isReply(l.text)) flush()
    else if (found && cleanName(found.name)) {
      flush()
      name = cleanName(found.name)
    } else if (name && !isNoise(l.text)) body.push(l)
  }
  flush()
  return out.length ? [{ text: 'Comments:', breakBefore: true }, ...out] : []
}

/** Options with percentages become list items. */
function poll(body: (Line | null)[]): (Line | null)[] {
  const option = (l: Line) => {
    const end = POLL_END.exec(l.text)
    if (end) return { name: end[1], percent: end[2] }
    const start = POLL_START.exec(l.text)
    return start && { name: start[2], percent: start[1] }
  }
  const isPoll =
    body.some((l) => l && VOTES.test(l.text)) || body.some((l, i) => l && option(l) && body[i + 1] && option(body[i + 1]!))
  if (!isPoll) return body
  return body.flatMap((l) => {
    if (!l) return [l]
    if (VOTES.test(l.text)) return []
    const o = option(l)
    return [o ? { ...l, text: `- ${trimJunk(o.name)} (${o.percent}%)` } : l]
  })
}

interface Post {
  blocks: Block[]
  cutOff: boolean
  size: number
}

function formatOne(all: (Line | null)[], o: PostOptions): Post {
  const author = findAuthor(all)
  const lines = author ? all.slice(author.start) : all.filter((l, i) => !(l && i < 5 && isSocial(l.text)))

  // An embedded post: its author comes after the comment of whoever reposted it.
  let embedded: Author | null = null
  let at = -1
  for (let i = 0; author && i < lines.length && !embedded; i++) {
    const l = lines[i]
    if (l && isReactionsBar(l.text)) break
    if (l && isAuthor(l.text) && (i === 0 || isInset(lines.slice(0, i), l))) {
      embedded = authorAt(lines, i)
      at = i
    }
  }

  const collect = (from: (Line | null)[]) => {
    const body: (Line | null)[] = []
    const heights: number[] = []
    let i = 0
    for (; i < from.length; i++) {
      const l = from[i]
      if (l && !o.includeMediaText) {
        const graphic = heights.length >= 3 && l.lineHeight > median(heights) * GRAPHIC
        if ((author || body.length > 0) && (isTranslation(l.text) || isReactionsBar(l.text) || graphic)) break
        if (body.length > 0 && (DOCUMENT.test(l.text) || VIDEO.test(l.text) || (domainOf(l.text) && l.breakBefore === false))) {
          // A card without a translation link above it. Its title is already in the body.
          const card = DOCUMENT.exec(l.text)?.[1] || VIDEO.test(l.text) ? 0 : body.at(-1)?.breakBefore ? 1 : body.at(-2)?.breakBefore ? 2 : -1
          if (card >= 0) {
            body.length -= card
            i -= card
            break
          }
        }
      }
      if (l && (isNoise(l.text) || (o.stripHashtags && (isHashtags(l) || isNearHashtags(l, [from[i - 1], from[i + 1]]))))) continue
      if (l) heights.push(l.lineHeight)
      body.push(l)
    }
    const end = from.findIndex((l, k) => k >= i && l && isReactionsBar(l.text))
    const cards = o.includeMediaText ? [] : media(from.slice(i, end < 0 ? undefined : end))
    const after = end < 0 ? from.slice(i) : from.slice(end)
    return { blocks: [...joinLines(poll(body)), ...cards], cutOff: body.at(-1)?.truncated ?? false, after }
  }

  const main = collect(embedded ? lines.slice(embedded.start) : lines)
  const blocks: Block[] = []
  let cutOff = main.cutOff
  if (embedded && author) {
    const name = author.text.split(' — ')[0]
    const own = collect(lines.slice(0, at))
    cutOff ||= own.cutOff
    blocks.push({ text: `Reposted by ${name}: ${own.blocks.map((b) => b.text).join('\n')}`.trimEnd(), breakBefore: false })
    blocks.push({ text: embedded.text, breakBefore: true })
  } else if (author) blocks.push({ text: author.text, breakBefore: false })
  if (main.blocks[0] && blocks.length) main.blocks[0].breakBefore = true
  const size = main.blocks.reduce((n, b) => n + b.text.length, 0)
  blocks.push(...main.blocks)
  if (main.after.some((l) => l && isReply(l.text))) blocks.push(...comments(main.after))
  return { blocks, cutOff, size }
}

export function formatPost(lines: (Line | null)[], o: PostOptions): { blocks: Block[]; cutOff: boolean } {
  if (!o.cleanNoise) return { blocks: joinLines(lines), cutOff: lines.some((l) => l?.truncated) }
  // Of several posts in a feed, the one that is really on the screen has the most text.
  return split(lines).map((p) => formatOne(p, o)).reduce((a, b) => (b.size > a.size ? b : a))
}

/** The page surely shows a post. */
export const looksLikePost = (lines: { text: string }[]) =>
  lines.some((l, i) => isAuthor(l.text) && lines.slice(i + 1, i + 5).some((n) => isAge(n.text))) ||
  lines.some((l) => isTranslation(l.text) || isSocial(l.text))
