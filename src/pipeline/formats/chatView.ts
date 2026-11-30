import { GAP } from '../join.ts'

export interface Attachment {
  type: 'file' | 'image' | 'voice' | 'link' | 'deleted'
  /** The file name or the link's title. */
  name?: string
  size?: string
  domain?: string
}

export interface ChatLine {
  text: string
  attachment?: Attachment
}

export interface Profile {
  name: string
  degree: string
  headline: string
}

export type ChatItem =
  | { kind: 'date'; text: string }
  | { kind: 'gap' }
  /** What was sent under one header. `?` is an unknown sender. */
  | { kind: 'message'; sender: string; me: boolean; time: string; lines: ChatLine[] }

export interface Chat {
  profile: Profile | null
  partner: string | null
  items: ChatItem[]
}

/** The words of the readable format, in the language of the UI. */
export interface ChatLabels {
  with: string
  me: string
  image: string
  voice: string
  deleted: string
}

export function attachmentMark(a: Attachment): string {
  if (a.type === 'file') return `[file: ${a.name}]`
  if (a.type === 'link') return `[link: ${a.name} — ${a.domain}]`
  return { image: '[image]', voice: '[voice message]', deleted: '[deleted]' }[a.type]
}

/** "Sender: text", with the next lines indented. */
export function compact({ profile: p, items }: Chat, times: boolean): string {
  const out = p ? [`[Chat with ${p.name} (${p.degree})${p.headline ? ` — ${p.headline}` : ''}]`] : []
  let open: string | null = null
  for (const item of items) {
    if (item.kind !== 'message') {
      out.push(item.kind === 'date' ? `--- ${item.text} ---` : GAP)
      open = null
      continue
    }
    const sender = item.me ? 'Me' : item.sender
    const label = `${times && item.time ? `[${item.time}] ` : ''}${sender}: `
    item.lines.forEach((l, i) => out.push((i === 0 && open !== sender ? label : '  ') + l.text))
    open = sender
  }
  return out.join('\n')
}

/** First names, unless two people share one. */
export function shortNames(items: ChatItem[]): Map<string, string> {
  const names = [...new Set(items.flatMap((i) => (i.kind === 'message' && !i.me ? [i.sender] : [])))]
  const first = (n: string) => n.split(' ')[0]
  return new Map(names.map((n) => [n, names.some((o) => o !== n && first(o) === first(n)) ? n : first(n)]))
}

/** The names to choose from when nobody in the conversation is known to be the user. */
export function whoIsMe({ partner, items }: Chat): string[] {
  const messages = items.filter((i) => i.kind === 'message')
  if (messages.some((m) => m.me)) return []
  return [...new Set(messages.map((m) => m.sender))].filter((n) => n !== '?' && n !== partner)
}

export function readableLine({ text, attachment: a }: ChatLine, labels: Omit<ChatLabels, 'with' | 'me'>): string {
  if (!a) return text
  if (a.type === 'deleted') return `(${labels.deleted})`
  if (a.type === 'file') return `📎 ${a.name}`
  return `📎 ${a.type === 'link' ? [a.name, a.domain].filter(Boolean).join(' — ') : labels[a.type]}`
}

/** One block per turn: the sender on its own line, then the lines. */
export function readable({ profile, partner, items }: Chat, labels: ChatLabels, times: boolean): string {
  const names = shortNames(items)
  const blocks: string[][] = []
  const name = profile?.name ?? partner
  if (name) blocks.push([`${labels.with.replace('{name}', name)}${profile?.headline ? ` · ${profile.headline}` : ''}`])
  let open: string | null = null
  for (const [i, item] of items.entries()) {
    if (item.kind !== 'message') {
      const line = item.kind === 'date' ? `— ${item.text} —` : GAP
      // The date of the first message belongs to the title.
      if (i === 0 && blocks.length) blocks[0].push(line)
      else blocks.push([line])
      open = null
      continue
    }
    const sender = item.me ? labels.me : names.get(item.sender)!
    const key = item.me ? 'me' : `other ${item.sender}`
    if (open !== key) blocks.push([`${times && item.time ? `[${item.time}] ` : ''}${sender}:`])
    blocks.at(-1)!.push(...item.lines.map((l) => readableLine(l, labels)))
    open = key
  }
  return blocks.map((b) => b.join('\n')).join('\n\n')
}
