import { cleanPage, findSticky, sameScreen, type Line } from './cleanPage.ts'
import { GAP, joinLines, render, spaced, type Block } from './join.ts'
import { dedupeBlocks, merge } from './merge.ts'
import { detect, strongType, type ContentType } from './detect.ts'
import { buildChat, readChat } from './formats/chat.ts'
import { compact, readable, type Chat, type ChatLabels } from './formats/chatView.ts'
import { formatJob } from './formats/job.ts'
import { lean } from './formats/lean.ts'
import { formatPost } from './formats/post.ts'
import { findOrder, isCovered, type PageMeta } from './order.ts'
import type { OcrPage } from './types.ts'

export interface PageInput extends PageMeta {
  page: OcrPage
}

export interface Options {
  dedupe: boolean
  /** Keep the given order instead of finding it. */
  manual: boolean
  type?: 'auto' | ContentType
  cleanNoise?: boolean
  lean?: boolean
  stripHashtags?: boolean
  includeMediaText?: boolean
  chatTimes?: boolean
  myName?: string
  /** With labels the text is readable. Without them it is compact, the shortest. */
  labels?: ChatLabels
}

export interface Distilled {
  text: string
  /** The merged OCR text before the format rules. */
  original: string
  type: ContentType
  /** The conversation behind the text. */
  chat: Chat | null
  /** The user's name, when a 1:1 chat shows it. */
  me: string | null
  /** The post or the job description ends with "…more". */
  cutOff: boolean
  /** Indexes of the input in reading order. A duplicate comes right after its original. */
  order: number[]
  duplicates: Set<number>
  gaps: Set<number>
  /** Screens that look like a different item: no overlap, and another type. */
  unrelated: Set<number>
  confidence: number
}

/**
 * The whole text of a batch of screenshots, each piece of text once, in reading order.
 * Screens of a different item are formatted on their own, after the main one.
 */
export function distill(inputs: PageInput[], options: Options): Distilled {
  const whole = distillOne(inputs, options)
  const forced = options.type && options.type !== 'auto'
  if (whole.unrelated.size === 0 || forced || options.manual) return whole

  const other = (i: number) => whole.unrelated.has(i)
  const parts = [whole.order.filter((i) => !other(i)), whole.order.filter(other)].map((ids) => {
    const sorted = [...ids].sort((a, b) => a - b)
    const r = distill(sorted.map((i) => inputs[i]), options)
    const back = (set: Iterable<number>) => [...set].map((k) => sorted[k])
    return { ...r, order: back(r.order), duplicates: back(r.duplicates), gaps: back(r.gaps) }
  })
  const join = (f: (p: (typeof parts)[number]) => string) => parts.map(f).filter(Boolean).join(`\n\n${GAP}\n\n`)
  return {
    ...parts[0],
    // The other item would be missing from the bubbles.
    chat: null,
    text: join((p) => p.text),
    original: join((p) => p.original),
    order: parts.flatMap((p) => p.order),
    duplicates: new Set(parts.flatMap((p) => p.duplicates)),
    gaps: new Set(parts.flatMap((p) => p.gaps)),
    confidence: whole.confidence,
    unrelated: whole.unrelated,
  }
}

function distillOne(inputs: PageInput[], options: Options): Distilled {
  const { dedupe, manual, cleanNoise = true } = options
  const type = !options.type || options.type === 'auto' ? detect(inputs.map((i) => i.page)) : options.type
  const all = [...inputs.keys()]
  const copyOf = new Map<number, number>()
  for (const i of all) {
    const original = all.find((j) => j < i && !copyOf.has(j) && sameScreen(inputs[j].page, inputs[i].page))
    if (original !== undefined) copyOf.set(i, original)
  }
  const unique = all.filter((i) => !copyOf.has(i))
  const sticky = findSticky(unique.map((i) => inputs[i].page))
  // The top bar of a chat repeats on every screen too, but it names the partner.
  const chat = type === 'chat' ? readChat(unique.map((i) => inputs[i].page), options.myName ?? '') : null
  const lines = new Map<number, Line[]>(
    unique.map((i, k) => [i, chat?.pages[k].lines ?? cleanPage(inputs[i].page, sticky, cleanNoise)]),
  )

  for (const i of unique) {
    const original = unique.find(
      (j) => j !== i && !copyOf.has(j) && isCovered(lines.get(i)!, lines.get(j)!),
    )
    if (original !== undefined) copyOf.set(i, original)
  }

  const used = all.filter((i) => !copyOf.has(i))
  const order = manual ? used : findOrder(used.map((i) => lines.get(i)!), used.map((i) => inputs[i])).map((k) => used[k])
  const merged = merge(order.map((i) => lines.get(i)!))
  const kept = merged.lines.filter((l) => l !== null)
  // Weighted by length, so short noisy lines don't dominate.
  const chars = kept.reduce((s, l) => s + l.text.length, 0)

  const finish = (blocks: Block[]) => (dedupe ? dedupeBlocks(blocks) : blocks)
  let text: string
  let cutOff = false
  let view: Chat | null = null
  const write = (blocks: Block[]) => render(options.labels ? spaced(blocks) : blocks)
  if (chat) {
    const profile = order.length > 0 ? chat.pages[unique.indexOf(order[0])].profile : null
    view = { profile, partner: chat.partner, items: buildChat(merged.lines, chat.me) }
    const times = options.chatTimes ?? false
    text = options.labels ? readable(view, options.labels, times) : compact(view, times)
  } else if (type === 'job') {
    const { top, description, company, cutOff: cut } = formatJob(merged.lines, cleanNoise)
    const full = finish(description)
    text = write([...top, ...(options.lean ? lean(full, inputs.some((i) => i.page.plain)) : [...full, ...finish(company)])])
    cutOff = cut
  } else {
    const post = formatPost(merged.lines, {
      cleanNoise,
      stripHashtags: options.stripHashtags ?? true,
      includeMediaText: options.includeMediaText ?? false,
    })
    text = write(finish(post.blocks))
    cutOff = post.cutOff
  }
  const raw = merge(order.map((i) => cleanPage(inputs[i].page, sticky)))

  // Runs of overlapping screens. A run of another type is a different item.
  const runs: number[][] = []
  order.forEach((i, k) => (k === 0 || merged.gaps.has(k) ? runs.push([i]) : runs.at(-1)!.push(i)))
  const typeOf = (run: number[]) => run.map((i) => strongType(inputs[i].page)).find((t) => t !== null)
  const unrelated = new Set(runs.filter((r) => runs.length > 1 && (typeOf(r) ?? type) !== type).flat())
  for (const [copy, original] of copyOf) if (unrelated.has(original)) unrelated.add(copy)
  if (unrelated.size >= all.length) unrelated.clear()

  return {
    unrelated,
    text,
    original: render(joinLines(raw.lines)),
    type,
    chat: view,
    me: chat?.me ?? null,
    cutOff,
    order: manual ? all : order.flatMap((i) => withCopies(i, copyOf)),
    duplicates: new Set([...copyOf.keys(), ...[...merged.duplicates].map((k) => order[k])]),
    gaps: new Set([...merged.gaps].map((k) => order[k])),
    confidence: chars ? kept.reduce((s, l) => s + l.confidence * l.text.length, 0) / chars : 0,
  }
}

/** A copy can itself have copies. */
const withCopies = (i: number, copyOf: Map<number, number>): number[] => [
  i,
  ...[...copyOf].filter(([, original]) => original === i).flatMap(([copy]) => withCopies(copy, copyOf)),
]
