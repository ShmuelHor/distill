import { createWorker, OEM, PSM, type LoggerMessage, type Worker } from 'tesseract.js'
import type { OcrPage } from '../pipeline/types'
import { processPixels, type PreprocessOptions, type Rect } from './pixels'
import { recognizePage, type Mode } from './recognize'

export type ErrorKey = 'notImage' | 'loadFailed' | 'ocrFailed' | 'cancelled'

export class OcrError extends Error {
  key: ErrorKey
  constructor(key: ErrorKey) {
    super(key)
    this.key = key
  }
}

export interface Recognized {
  page: OcrPage
  /** A small JPEG for the thumbnail strip. */
  thumb: Blob | null
}

export type Progress = { key: 'loadingModel' | 'initializing' | 'recognizing'; percent: number }

const base = () => `${location.origin}/tesseract/v${__TESSERACT_VERSION__}`

let worker: Promise<Worker> | null = null
let onLog: (m: LoggerMessage) => void = () => {}

let mode: Mode = 'page'

/** One worker for both modes, to protect the memory of the phone. */
async function setMode(w: Worker, next: Mode) {
  if (mode === next) return
  // Set first: after a failed switch the next call must not trust the old mode.
  mode = next
  await w.reinitialize(next === 'page' ? 'heb+eng' : 'heb', OEM.LSTM_ONLY)
  await w.setParameters({ tessedit_pageseg_mode: next === 'page' ? PSM.AUTO : PSM.SINGLE_WORD })
}

let lastActivity = 0
let loading = false
let abort: ((e: OcrError) => void) | null = null

/** Nothing was heard from the worker for too long. Only meaningful after the page was in the background. */
export const isStalled = () => abort !== null && Date.now() - lastActivity > (loading ? 60_000 : 20_000)

/** Frees the engine. The next image starts a new one. */
export async function stopWorker() {
  const old = worker
  worker = null
  mode = 'page'
  // A worker that iOS killed never answers, so nobody waits for this.
  await old?.then((w) => w.terminate()).catch(() => {})
}

/** Ends the running scan, whose image then fails with `cancelled`. */
export function cancelScan() {
  const stop = abort
  void stopWorker()
  stop?.(new OcrError('cancelled'))
}

/** Loads the engine before the first image needs it. */
export const warmUp = () => getWorker().then(() => {}, () => {})

function getWorker(): Promise<Worker> {
  worker ??= createWorker('heb+eng', OEM.LSTM_ONLY, {
    workerPath: `${base()}/worker.min.js`,
    workerBlobURL: false,
    corePath: base(),
    langPath: base(),
    cachePath: `v${__TESSERACT_VERSION__}`,
    logger: (m: LoggerMessage) => {
      lastActivity = Date.now()
      loading = m.status !== 'recognizing text'
      onLog(m)
    },
    errorHandler: () => {},
  }).catch(() => {
    worker = null
    throw new OcrError('loadFailed')
  })
  return worker
}

/** A small part of the image. Text and dots are dark on light, whatever the theme. */
function readPixels(bitmap: ImageBitmap, r: Rect, enhance: boolean): Uint8ClampedArray {
  const canvas = render(bitmap, r, 1, enhance)
  const { data } = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, canvas.width, canvas.height)
  canvas.width = canvas.height = 0
  return data
}

function render(bitmap: ImageBitmap, r: Rect, scale: number, enhance: boolean): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(r.width * scale)
  canvas.height = Math.round(r.height * scale)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, r.x, r.y, r.width, r.height, 0, 0, canvas.width, canvas.height)
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height)
  processPixels(data.data, enhance)
  ctx.putImageData(data, 0, 0)
  return canvas
}

async function makeThumb(bitmap: ImageBitmap): Promise<Blob | null> {
  const canvas = document.createElement('canvas')
  canvas.width = 228
  canvas.height = Math.max(1, Math.round((bitmap.height / bitmap.width) * 228))
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8))
  canvas.width = canvas.height = 0
  return blob
}

export async function recognizeFile(
  file: Blob,
  options: PreprocessOptions,
  report: (p: Progress) => void,
): Promise<Recognized> {
  let alive = true
  const aborted = new Promise<never>((_, reject) => {
    abort = reject
  })
  aborted.catch(() => {})
  lastActivity = Date.now()
  let pass = 0
  let shown = 0
  onLog = (m) => {
    if (!alive) return
    if (m.status === 'recognizing text') {
      // The main pass is most of the work; the passes over the gaps fill the rest.
      const p = pass <= 1 ? m.progress * 85 : 85 + (1 - 1 / pass) * 14
      shown = Math.max(shown, Math.round(p))
      report({ key: 'recognizing', percent: shown })
    } else {
      report({ key: m.status.startsWith('init') ? 'initializing' : 'loadingModel', percent: 0 })
    }
  }

  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    abort = null
    throw new OcrError('notImage')
  })
  try {
    const w = await Promise.race([getWorker(), aborted])
    const reading = recognizePage(
      bitmap.width,
      bitmap.height,
      options.autoCrop,
      (r, s) => render(bitmap, r, s, options.enhance),
      async (canvas, next) => {
        // A cancelled scan must not touch the engine of the next one.
        if (!alive) throw new OcrError('cancelled')
        await setMode(w, next)
        pass++
        const { data } = await w.recognize(canvas, {}, { blocks: true, text: false })
        canvas.width = canvas.height = 0 // Safari frees canvas memory only this way
        return data.blocks ?? []
      },
      (r) => readPixels(bitmap, r, options.enhance),
    )
    reading.catch(() => {})
    const page = await Promise.race([reading, aborted])
    await Promise.race([setMode(w, 'page'), aborted])
    return { page, thumb: await makeThumb(bitmap) }
  } catch (e) {
    throw e instanceof OcrError ? e : new OcrError('ocrFailed')
  } finally {
    alive = false
    abort = null
    bitmap.close()
    onLog = () => {}
  }
}
