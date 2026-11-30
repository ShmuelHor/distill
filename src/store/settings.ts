import { get, set } from 'idb-keyval'
import { create } from 'zustand'
import type { ContentType } from '../pipeline/detect'

export interface Settings {
  autoCrop: boolean
  enhance: boolean
  dedupe: boolean
  cleanNoise: boolean
  lean: boolean
  stripHashtags: boolean
  includeMediaText: boolean
  chatTimes: boolean
  promptDefault: boolean
  autoCopy: boolean
  historyEnabled: boolean
  debug: boolean
  myName: string
  copyFormat: 'readable' | 'compact'
  type: 'auto' | ContentType
  /** Prompts the user changed. The defaults are in the locale files. */
  prompts: Partial<Record<ContentType, string>>
}

const KEY = 'settings'
export const defaultSettings: Settings = {
  autoCrop: true, enhance: true, dedupe: true, cleanNoise: true, lean: false, stripHashtags: true,
  includeMediaText: false, chatTimes: false, promptDefault: true, autoCopy: false, historyEnabled: true,
  debug: false, myName: '', copyFormat: 'readable', type: 'auto', prompts: {},
}

export const useSettings = create<Settings & { update: (patch: Partial<Settings>) => void }>()((setState, getState) => ({
  ...defaultSettings,
  update: (patch) => {
    setState(patch)
    const settings: Partial<ReturnType<typeof getState>> = { ...getState() }
    delete settings.update
    // Storage can be unavailable (private mode); the app works without it.
    set(KEY, settings).catch(() => {})
  },
}))

export const settingsReady = get<Partial<Settings>>(KEY)
  .catch(() => undefined)
  .then((saved) => {
    const debug = new URLSearchParams(location.search).get('debug') === '1'
    useSettings.setState({ ...saved, ...(debug ? { debug } : {}) })
  })
