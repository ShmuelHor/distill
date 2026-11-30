import { del, delMany, get, keys, set } from 'idb-keyval'
import type { ContentType } from '../pipeline/detect'
import type { OcrPage } from '../pipeline/types'
import type { Item } from './scan'

/** Private screenshots must not stay on the phone. */
export const MAX_AGE = 24 * 60 * 60 * 1000

export interface SavedBatch {
  session: string
  savedAt: number
  items: { id: number; state: 'waiting' | 'done' | 'error'; page: OcrPage | null; errorKey: string | null }[]
  manual: boolean
  lean: boolean | null
  prompt: 'none' | ContentType | null
  view: 'chat' | 'text'
  text: string
  base: string
  edited: boolean
}

/** Bytes and not a Blob: Safari can lose the file behind a stored Blob. */
interface SavedImage {
  bytes: ArrayBuffer
  type: string
  name: string
  lastModified: number
  thumb: ArrayBuffer | null
}

const KEY = 'batch'
const image = (id: number) => `batch-image-${id}`
export const isExpired = (savedAt: number, now = Date.now()) => now - savedAt > MAX_AGE

/** The images that are already stored, with or without their thumbnail. */
let stored = new Map<number, boolean>()
let queue: Promise<unknown> = Promise.resolve()
const enqueue = <T>(job: () => Promise<T>): Promise<T | undefined> => {
  // Storage can be full or unavailable; the app works without it.
  const next = queue.then(job).catch(() => undefined)
  queue = next
  return next
}

export const saveBatch = (batch: SavedBatch, items: Item[]) =>
  enqueue(async () => {
    const gone = [...stored.keys()].filter((id) => !items.some((i) => i.id === id))
    await delMany(gone.map(image))
    gone.forEach((id) => stored.delete(id))
    for (const { id, file, thumbBlob } of items) {
      if (stored.get(id) === true || (stored.has(id) && !thumbBlob)) continue
      const saved: SavedImage = {
        bytes: await file.arrayBuffer(), type: file.type, name: file.name, lastModified: file.lastModified,
        thumb: thumbBlob ? await thumbBlob.arrayBuffer() : null,
      }
      await set(image(id), saved)
      stored.set(id, thumbBlob !== null)
    }
    await set(KEY, batch)
  })

export const clearBatch = () =>
  enqueue(async () => {
    stored = new Map()
    await del(KEY)
    await delMany((await keys()).filter((k) => String(k).startsWith('batch-image-')))
  })

export async function loadBatch(): Promise<{ batch: SavedBatch; items: Pick<Item, 'id' | 'file' | 'thumbBlob' | 'state' | 'page' | 'errorKey'>[] } | null> {
  const batch = await get<SavedBatch>(KEY).catch(() => undefined)
  if (!batch || isExpired(batch.savedAt)) {
    // Also images of a batch that was never completely written.
    await clearBatch()
    return null
  }
  const items = []
  for (const i of batch.items) {
    const saved = await get<SavedImage>(image(i.id)).catch(() => undefined)
    if (!saved) continue
    stored.set(i.id, saved.thumb !== null)
    items.push({
      ...i,
      file: new File([saved.bytes], saved.name, { type: saved.type, lastModified: saved.lastModified }),
      thumbBlob: saved.thumb ? new Blob([saved.thumb], { type: 'image/jpeg' }) : null,
    })
  }
  return items.length ? { batch, items } : null
}
