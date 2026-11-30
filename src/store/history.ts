import { del, get, set } from 'idb-keyval'
import { create } from 'zustand'
import type { ContentType } from '../pipeline/detect'
import { useSettings } from './settings'

export interface Entry {
  id: string
  type: ContentType
  title: string
  text: string
  date: number
  tokens: number
}

const KEY = 'history'
export const MAX_ENTRIES = 5

/** The newest first. An entry of the same batch is replaced in place. */
export function upsert(entries: Entry[], entry: Entry): Entry[] {
  const at = entries.findIndex((e) => e.id === entry.id)
  if (at >= 0) return entries.map((e, i) => (i === at ? { ...entry, date: e.date } : e))
  return [entry, ...entries].slice(0, MAX_ENTRIES)
}

interface HistoryState {
  entries: Entry[]
  deleted: Entry[] | null
  save: (entry: Entry) => void
  remove: (id: string) => void
  clear: () => void
  undo: () => void
  dropDeleted: () => void
  /** Without Undo: for turning the history off and deleting all data. */
  wipe: () => void
}

export const useHistory = create<HistoryState>()((setState, getState) => {
  const put = (entries: Entry[], deleted: Entry[] | null) => {
    setState({ entries, deleted })
    set(KEY, entries).catch(() => {})
  }
  return {
    entries: [],
    deleted: null,
    save: (entry) => {
      if (useSettings.getState().historyEnabled) put(upsert(getState().entries, entry), getState().deleted)
    },
    remove: (id) => {
      const { entries } = getState()
      put(entries.filter((e) => e.id !== id), entries.filter((e) => e.id === id))
    },
    clear: () => put([], getState().entries),
    undo: () => {
      const { entries, deleted } = getState()
      if (!deleted) return
      const ids = new Set(entries.map((e) => e.id))
      const all = [...entries, ...deleted.filter((e) => !ids.has(e.id))]
      put(all.sort((a, b) => b.date - a.date).slice(0, MAX_ENTRIES), null)
    },
    dropDeleted: () => setState({ deleted: null }),
    wipe: () => {
      setState({ entries: [], deleted: null })
      del(KEY).catch(() => {})
    },
  }
})

void get<Entry[]>(KEY)
  .catch(() => undefined)
  .then((saved) => saved && useHistory.setState((s) => ({ entries: saved.reduceRight((all, e) => (all.some((x) => x.id === e.id) ? all : [...all, e]), s.entries).sort((a, b) => b.date - a.date).slice(0, MAX_ENTRIES) })))

useSettings.subscribe((s, old) => {
  if (old.historyEnabled && !s.historyEnabled) useHistory.getState().wipe()
})
