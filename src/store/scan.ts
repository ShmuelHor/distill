import { clear } from 'idb-keyval'
import { create } from 'zustand'
import i18n from '../i18n'
import type { Progress, Recognized } from '../ocr/engine'
import type { Chat } from '../pipeline/formats/chatView'
import type { ContentType } from '../pipeline/detect'
import type { OcrPage } from '../pipeline/types'
import { textTokens } from '../pipeline/tokens'
import { useHistory } from './history'
import { clearBatch, isExpired, loadBatch, saveBatch } from './persist'
import { settingsReady, useSettings } from './settings'

export const MAX_BYTES = 15 * 1024 * 1024
export const MAX_FILES = 20
export const UNDO_MS = 5000
export const MAX_TEXT = 200_000

/** The batch is pasted text, so it has no images to show. */
export const isText = (items: Item[]) => items.some((i) => i.page?.plain)

export interface Item {
  id: number
  file: File
  url: string
  /** A small copy, so the strip doesn't decode full screenshots. */
  thumb: string | null
  thumbBlob: Blob | null
  state: 'waiting' | 'processing' | 'done' | 'error'
  page: OcrPage | null
  errorKey: string | null
  duplicate: boolean
  /** Something is missing between the previous image and this one. */
  gap: boolean
  /** It looks like a different item than the rest. */
  unrelated: boolean
}

/** What the pipeline produced. */
interface Result {
  text: string
  confidence: number
  original: string
  chat: Chat | null
  detected: ContentType
  cutOff: boolean
}

/** The result fields, with what is needed to come back to an edited text. */
type EditState = Result & Pick<ScanState, 'base' | 'edited' | 'pending'>

/** Everything that Start over clears. */
type Session = Pick<
  ScanState,
  'items' | 'manual' | 'lean' | 'prompt' | 'view' | 'session' | 'selectedId' | keyof EditState
>

interface ScanState {
  status: 'empty' | 'working' | 'done' | 'error'
  items: Item[]
  selectedId: number | null
  /** The user arranged the images, so the order isn't detected any more. */
  manual: boolean
  text: string
  confidence: number
  /** The merged text before the format rules. */
  original: string
  showOriginal: boolean
  /** The conversation as bubbles. null for other types. */
  chat: Chat | null
  view: 'chat' | 'text'
  /** The user changed the text, so the bubbles no longer match it. */
  edited: boolean
  /** The text as it was generated, before any edit. */
  base: string
  /** A new result that would overwrite the edits. The user decides. */
  pending: Result | null
  undoEdit: { state: EditState; key: 'updated' | 'kept' } | null
  /** One batch is one history entry. */
  session: string
  startedAt: number
  /** The last Start over, until its Undo disappears. */
  cleared: Session | null
  /** The screen may lock, because there is no wake lock. */
  keepOpen: boolean
  detected: ContentType
  cutOff: boolean
  /** null follows the setting. */
  lean: boolean | null
  /** null follows the detected type. */
  prompt: 'none' | ContentType | null
  /** Increases when a batch finishes. */
  finished: number
  progress: Progress
  toast: string | null
  removed: { item: Item; index: number } | null
  /** Opened by the iOS Shortcut: the paste button comes first, also over a restored batch. */
  shortcut: boolean
  leaveShortcut: () => void
  pasteText: (text: string) => Promise<void>
  add: (files: Iterable<File>) => void
  select: (id: number) => void
  retry: (id?: number) => void
  move: (id: number, to: number) => void
  remove: (id: number) => void
  undo: () => void
  dropRemoved: () => void
  reset: () => void
  setLean: (lean: boolean) => void
  setPrompt: (prompt: 'none' | ContentType) => void
  toggleOriginal: () => void
  setView: (view: 'chat' | 'text') => void
  setText: (text: string) => void
  showToast: (key: string | null) => void
  recompose: (learn?: boolean) => void
  applyPending: () => void
  keepEdits: () => void
  undoChoice: () => void
  undoReset: () => void
  dropCleared: () => void
  restore: () => Promise<void>
}

type Core = typeof import('../core')
let core: Core | null = null
export const loadCore = async () => (core ??= await import('../core'))

const noProgress: Progress = { key: 'loadingModel', percent: 0 }

/** OCR results by file content, so removing, undoing or re-adding never repeats the OCR. */
const cache = new Map<string, Recognized>()

/** crypto.subtle is missing on http://<lan-ip>, so this is a plain 53-bit hash (cyrb53). */
async function hashFile(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (const x of bytes) {
    a = Math.imul(a ^ x, 2654435761)
    b = Math.imul(b ^ x, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return `${bytes.length}-${(b >>> 0).toString(36)}-${(a >>> 0).toString(36)}`
}

const labels = () => ({
  with: i18n.t('chat.with', { name: '{name}' }),
  me: i18n.t('chat.me'),
  image: i18n.t('chat.image'),
  voice: i18n.t('chat.voice'),
  deleted: i18n.t('chat.deleted'),
})

const editState = ({ text, confidence, original, chat, detected, cutOff, base, edited, pending }: ScanState): EditState => ({
  text, confidence, original, chat, detected, cutOff, base, edited, pending,
})

const blank = {
  selectedId: null, manual: false, text: '', base: '', original: '', chat: null, view: 'chat', edited: false, pending: null,
  undoEdit: null, showOriginal: false, lean: null, prompt: null, session: '',
} as const

const makeItem = (file: File, id: number): Item => ({
  id, file, url: URL.createObjectURL(file), thumb: null, thumbBlob: null, state: 'waiting',
  page: null, errorKey: null, duplicate: false, gap: false, unrelated: false,
})

const unfinished = (item: Item): Item => (item.state === 'processing' ? { ...item, state: 'waiting' } : item)

const newSession = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`

let nextId = 1
let running = false

const free = (item: Item) => {
  URL.revokeObjectURL(item.url)
  if (item.thumb) URL.revokeObjectURL(item.thumb)
}

export const useScan = create<ScanState>()((set, get) => {
  const patch = (id: number, change: Partial<Item>) =>
    set((s) => ({ items: s.items.map((i) => (i.id === id ? { ...i, ...change } : i)) }))

  /** Runs only the pure pipeline. */
  const compose = (learn = true) => {
    const { items, manual, lean } = get()
    const s = useSettings.getState()
    const done = items.filter((i) => i.page !== null)
    if (!core) return
    const r = core.distill(
      done.map((i) => ({ page: i.page!, name: i.file.name, lastModified: i.file.lastModified })),
      {
        dedupe: s.dedupe, manual, type: s.type, cleanNoise: s.cleanNoise, lean: lean ?? s.lean,
        stripHashtags: s.stripHashtags, includeMediaText: s.includeMediaText, chatTimes: s.chatTimes, myName: s.myName,
        labels: s.copyFormat === 'compact' ? undefined : labels(),
      },
    )
    const marked = new Map(done.map((i, k) => [i.id, { ...i, duplicate: r.duplicates.has(k), gap: r.gaps.has(k), unrelated: r.unrelated.has(k) }]))
    const next = manual
      ? items.map((i) => marked.get(i.id) ?? i)
      : [...r.order.map((k) => marked.get(done[k].id)!), ...items.filter((i) => i.page === null)]
    const result: Result = { text: r.text, confidence: r.confidence, original: r.original, chat: r.chat, detected: r.type, cutOff: r.cutOff }
    const { edited, base, text } = get()
    // Edits are never overwritten silently. A change that didn't affect the text needs no question.
    if (edited && r.text !== base) set({ items: next, pending: result, undoEdit: null })
    else set({ items: next, ...result, text: edited ? text : r.text, base: r.text, pending: null })
    // The name an empty setting was waiting for. It doesn't change this result.
    if (learn && r.me && !s.myName) s.update({ myName: r.me })
  }

  /** After a change in the batch: scan what is new, or finish right away. */
  const update = () => {
    const { items, selectedId } = get()
    if (items.length === 0) return set({ status: 'empty', ...blank })
    if (!items.some((i) => i.id === selectedId)) set({ selectedId: items[0].id })
    if (running || items.some((i) => i.state === 'waiting')) {
      set({ status: 'working' })
      void work()
      return
    }
    if (items.every((i) => i.state === 'error')) return set({ status: 'error' })
    if (!core) {
      // A restored batch needs the pipeline, but not the OCR.
      set({ status: 'working' })
      void loadCore().then(() => {
        set({ items: get().items.map((i) => (i.state === 'done' ? { ...i, errorKey: null } : i)) })
        update()
      }, () => set({ status: 'error', items: get().items.map((i) => ({ ...i, errorKey: 'error.loadFailed' })) }))
      return
    }
    compose()
    set({ status: 'done' })
  }

  /** One image at a time, to protect the memory of the phone. */
  const work = async () => {
    if (running) return
    running = true
    let item: Item | undefined
    const attempts = new Map<number, number>()
    while ((item = get().items.find((i) => i.state === 'waiting'))) {
      const { id, file } = item
      patch(id, { state: 'processing', errorKey: null })
      set({ progress: noProgress })
      try {
        const { autoCrop, enhance } = useSettings.getState()
        const key = `${await hashFile(file)}-${autoCrop}-${enhance}`
        let result = cache.get(key)
        if (!result) {
          const { recognizeFile } = await loadCore().catch(() => {
            throw { key: 'loadFailed' }
          })
          result = await recognizeFile(file, { autoCrop, enhance }, (progress) => set({ progress }))
          // After a reset nothing of the old images should stay in memory.
          if (get().items.length > 0 || get().removed) cache.set(key, result)
        }
        // Removed while it was scanned: an undo adds it again and finds the result in the cache.
        if (get().items.some((i) => i.id === id)) {
          patch(id, { state: 'done', page: result.page, thumbBlob: result.thumb, thumb: result.thumb && URL.createObjectURL(result.thumb) })
        }
      } catch (e) {
        const key = (e as { key?: string } | null)?.key ?? 'ocrFailed'
        const tries = (attempts.get(id) ?? 0) + 1
        attempts.set(id, tries)
        // Cancelled by Start over, or iOS killed the worker: start this image again.
        if (key === 'cancelled' && tries <= 3) patch(id, { state: 'waiting' })
        else patch(id, { state: 'error', errorKey: `error.${key === 'cancelled' ? 'ocrFailed' : key}` })
      }
    }
    running = false
    if (get().items.length === 0) return
    update()
    const first = get().items[0]
    if (first) set({ selectedId: first.id, finished: get().finished + 1 })
  }

  return {
    status: 'empty',
    items: [],
    confidence: 0,
    detected: 'post',
    cutOff: false,
    ...blank,
    startedAt: 0,
    cleared: null,
    keepOpen: false,
    finished: 0,
    progress: noProgress,
    toast: null,
    removed: null,
    shortcut: new URLSearchParams(location.search).get('from') === 'shortcut',

    leaveShortcut: () => {
      if (!get().shortcut) return
      const url = new URL(location.href)
      url.searchParams.delete('from')
      history.replaceState(null, '', url)
      set({ shortcut: false })
    },

    pasteText: async (text) => {
      if (!text.trim()) return set({ toast: 'error.pasteTextEmpty' })
      if (text.length > MAX_TEXT) return set({ toast: 'error.textTooLong' })
      await settingsReady
      const loaded = await loadCore().catch(() => null)
      if (!loaded) return set({ toast: 'error.loadFailed' })
      const items = loaded.textToPages(text).map((page): Item => {
        const id = nextId++
        return { ...makeItem(new File([], `text-${id}.txt`, { type: 'text/plain', lastModified: id }), id), state: 'done', page }
      })
      if (items.length === 0) return set({ toast: 'error.pasteTextEmpty' })
      get().reset()
      get().dropCleared()
      get().leaveShortcut()
      set({ items, session: newSession(), startedAt: Date.now() })
      update()
      set({ finished: get().finished + 1 })
    },

    add: (files) => {
      const added: Item[] = []
      // Images never join a pasted text, nor a batch that is hidden behind the paste button.
      const fresh = get().shortcut || isText(get().items)
      let room = MAX_FILES - (fresh ? 0 : get().items.length)
      for (const file of files) {
        // Some iOS sources give an empty type; decoding decides in that case.
        if (file.type && !file.type.startsWith('image/')) set({ toast: 'error.notImage' })
        else if (file.size > MAX_BYTES) set({ toast: 'error.tooLarge' })
        else if (room-- <= 0) set({ toast: 'error.tooMany' })
        else {
          added.push(makeItem(file, nextId++))
        }
      }
      if (added.length === 0) return
      if (fresh) get().reset()
      get().leaveShortcut()
      if (get().items.length === 0) {
        get().dropCleared()
        set({ session: newSession() })
      }
      set((s) => ({ items: [...s.items, ...added], startedAt: Date.now() }))
      update()
    },

    select: (selectedId) => set({ selectedId }),

    retry: (id) => {
      set((s) => ({
        items: s.items.map((i) => (i.state === 'error' && (id === undefined || i.id === id) ? { ...i, state: 'waiting' } : i)),
      }))
      update()
    },

    move: (id, to) => {
      const items = [...get().items]
      const from = items.findIndex((i) => i.id === id)
      if (from < 0 || to < 0 || to >= items.length || from === to) return
      items.splice(to, 0, ...items.splice(from, 1))
      set({ items, manual: true })
      update()
    },

    remove: (id) => {
      get().dropRemoved()
      const { items } = get()
      const index = items.findIndex((i) => i.id === id)
      if (index < 0) return
      // Removing the last image clears the text too, so its Undo must bring all of it back.
      if (items.length === 1) return get().reset()
      if (items[index].state === 'processing') core?.cancelScan()
      set({ items: items.filter((i) => i.id !== id), removed: { item: items[index], index } })
      update()
    },

    undo: () => {
      const { removed, items } = get()
      if (!removed) return
      // Its scan may have ended, or been thrown away, while it was out of the list.
      const item = unfinished(removed.item)
      if (items.length >= MAX_FILES) return set({ toast: 'error.tooMany' })
      set({ items: [...items.slice(0, removed.index), item, ...items.slice(removed.index)], removed: null })
      update()
    },

    dropRemoved: () => {
      const { removed } = get()
      if (removed) free(removed.item)
      set({ removed: null })
    },

    reset: () => {
      const s = get()
      s.dropRemoved()
      s.dropCleared()
      if (s.items.length === 0) return
      if (s.status === 'working') core?.cancelScan()
      const { items, manual, lean, prompt, view, session, selectedId, text, confidence, original, chat, detected, cutOff, base, edited, pending } = s
      set({
        cleared: { items, manual, lean, prompt, view, session, selectedId, text, confidence, original, chat, detected, cutOff, base, edited, pending },
        items: [],
      })
      update()
    },

    undoReset: () => {
      const { cleared, items } = get()
      if (!cleared || items.length > 0) return
      set({ ...cleared, items: cleared.items.map(unfinished), cleared: null, startedAt: Date.now() })
      const { pending } = cleared
      update()
      // The question about the edits comes back too.
      if (pending && get().status === 'done') set({ pending })
    },

    dropCleared: () => {
      const { cleared } = get()
      if (!cleared) return
      cleared.items.forEach(free)
      if (get().items.length === 0) cache.clear()
      set({ cleared: null })
    },

    restore: async () => {
      await settingsReady
      const saved = await loadBatch()
      // The user was faster.
      if (!saved || get().items.length > 0) return
      const { session, savedAt, manual, lean, prompt, view, text, base, edited } = saved.batch
      const items = saved.items.map((i): Item => ({
        ...makeItem(i.file, i.id), ...i, thumb: i.thumbBlob && URL.createObjectURL(i.thumbBlob),
      }))
      nextId = Math.max(nextId, ...items.map((i) => i.id + 1))
      const resumed = items.some((i) => i.state === 'waiting')
      set({ items, session, startedAt: savedAt, manual, lean, prompt, view, text, base, edited, toast: resumed ? 'status.resumed' : null })
      update()
    },

    setLean: (lean) => {
      set({ lean })
      get().recompose()
    },
    setPrompt: (prompt) => set({ prompt }),
    toggleOriginal: () => set((s) => ({ showOriginal: !s.showOriginal })),
    setView: (view) => set({ view, showOriginal: false }),
    setText: (text) => set((s) => ({ text, edited: text !== s.base || s.pending !== null, undoEdit: null })),
    showToast: (toast) => set({ toast }),
    recompose: (learn) => {
      if (get().status === 'done') compose(learn)
    },

    applyPending: () => {
      const s = get()
      if (!s.pending) return
      set({ ...s.pending, base: s.pending.text, edited: false, pending: null, undoEdit: { state: editState(s), key: 'updated' } })
    },
    // The same result must not ask again.
    keepEdits: () => {
      const s = get()
      if (s.pending) set({ base: s.pending.text, pending: null, undoEdit: { state: editState(s), key: 'kept' } })
    },
    undoChoice: () => {
      const { undoEdit } = get()
      if (undoEdit) set({ ...undoEdit.state, undoEdit: null })
    },
  }
})

const COMPOSE_KEYS = [
  'dedupe', 'type', 'cleanNoise', 'lean', 'stripHashtags', 'includeMediaText', 'chatTimes', 'myName', 'copyFormat',
] as const

useSettings.subscribe((s, old) => {
  if (COMPOSE_KEYS.some((k) => s[k] !== old[k])) {
    // A name that the user clears must not come back by itself.
    useScan.getState().recompose(s.myName === old.myName)
  }
})

// The labels in the text are in the language of the UI.
i18n.on('languageChanged', () => useScan.getState().recompose())

/** `Company – Title`, the chat partner, or the first line. */
function titleOf({ detected, chat, text }: ScanState): string {
  const lines = text.split('\n').filter((l) => l.trim())
  if (detected === 'chat') return chat?.profile?.name ?? chat?.partner ?? lines[0] ?? ''
  return (detected === 'job' ? lines.slice(0, 2).join(' – ') : (lines[0] ?? '')).slice(0, 120)
}

const SAVE_MS = 400
let saveTimer: ReturnType<typeof setTimeout> | undefined
let paused = false

function save() {
  const s = useScan.getState()
  if (paused) return
  if (s.items.length === 0) return void clearBatch()
  const { session, manual, lean, prompt, view, text, base, edited } = s
  const items = s.items.map(({ id, state, page, errorKey }) => ({ id, page, errorKey, state: state === 'processing' ? ('waiting' as const) : state }))
  void saveBatch({ session, savedAt: s.startedAt, items, manual, lean, prompt, view, text, base, edited }, s.items)
  if (s.status === 'done' && text.trim()) {
    useHistory.getState().save({ id: session, type: s.detected, title: titleOf(s), text, date: Date.now(), tokens: textTokens(text) })
  }
}

const SAVED = ['items', 'text', 'base', 'edited', 'manual', 'lean', 'prompt', 'view', 'status'] as const
useScan.subscribe((s, old) => {
  if (SAVED.every((k) => s[k] === old[k]) || (s.items.length === 0 && old.items.length === 0)) return
  clearTimeout(saveTimer)
  saveTimer = setTimeout(save, SAVE_MS)
})

/** The batch is private, so it is dropped after a day, also when the page was left open. */
function dropExpired() {
  const s = useScan.getState()
  if (s.items.length === 0 || !isExpired(s.startedAt)) return
  s.reset()
  useScan.getState().dropCleared()
}

let lock: WakeLockSentinel | null = null
async function keepAwake() {
  const working = useScan.getState().status === 'working'
  if (!working || document.hidden) {
    const old = lock
    lock = null
    await old?.release().catch(() => {})
    return
  }
  if (lock && !lock.released) return
  const next = (await navigator.wakeLock?.request('screen').catch(() => null)) ?? null
  // It may have ended while the lock was requested.
  if (next && useScan.getState().status !== 'working') return void next.release().catch(() => {})
  lock = next
  useScan.setState({ keepOpen: next === null })
}

useScan.subscribe((s, old) => {
  if (s.status !== old.status) void keepAwake()
})

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    // iOS may end the page without another event.
    clearTimeout(saveTimer)
    if (useScan.getState().items.length > 0) save()
    void keepAwake()
    return
  }
  dropExpired()
  void keepAwake()
  // iOS may have killed the worker. A living one gets a moment to say something.
  setTimeout(() => {
    if (useScan.getState().status !== 'working' || !core?.isStalled()) return
    useScan.setState({ toast: 'status.resumed' })
    core.cancelScan()
  }, 3000)
})
setInterval(dropExpired, 10 * 60 * 1000)

/** Everything the app keeps, on the disk and in memory. */
export async function deleteEverything(reset: () => void) {
  paused = true
  clearTimeout(saveTimer)
  const s = useScan.getState()
  s.reset()
  useScan.getState().dropCleared()
  cache.clear()
  await core?.stopWorker()
  useHistory.getState().wipe()
  reset()
  await clearBatch()
  await Promise.all([
    clear().catch(() => {}),
    ...('caches' in window ? (await caches.keys()).map((k) => caches.delete(k)) : []),
  ])
  localStorage.clear()
  clearTimeout(saveTimer)
  paused = false
  useScan.setState({ toast: 'toast.allDeleted' })
}
