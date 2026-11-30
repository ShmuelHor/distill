/** Usage: npm run fixtures:ocr [-- --model=4.0.0_best_int --dry --no-enhance --langs=heb+eng --extra] */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import Tesseract from 'tesseract.js'
import { processPixels, type Rect } from '../src/ocr/pixels.ts'
import { recognizePage, type Mode } from '../src/ocr/recognize.ts'
import type { OcrPage } from '../src/pipeline/types.ts'
import { accuracy } from './accuracy.ts'

const arg = (name: string, fallback: string) =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback
const flag = (name: string) => process.argv.includes(`--${name}`)

const model = arg('model', '4.0.0_best_int')
const langPath = mkdtempSync(join(tmpdir(), 'distill-lang-'))
for (const l of ['heb', 'eng']) {
  cpSync(`node_modules/@tesseract.js-data/${l}/${model}/${l}.traineddata.gz`, join(langPath, `${l}.traineddata.gz`))
}

const worker = await Tesseract.createWorker(arg('langs', 'heb+eng'), Tesseract.OEM.LSTM_ONLY, { langPath, cacheMethod: 'none' })
await worker.setParameters({ tessedit_pageseg_mode: arg('psm', '3') as Tesseract.PSM })

let mode: Mode = 'page'
async function setMode(next: Mode) {
  if (mode === next) return
  mode = next
  await worker.reinitialize(next === 'page' ? arg('langs', 'heb+eng') : 'heb', Tesseract.OEM.LSTM_ONLY)
  await worker.setParameters({ tessedit_pageseg_mode: next === 'page' ? (arg('psm', '3') as Tesseract.PSM) : Tesseract.PSM.SINGLE_WORD })
}

async function ocr(file: string): Promise<OcrPage> {
  const img = await loadImage(file)
  const draw = (r: Rect, s: number) => {
    const canvas = createCanvas(Math.round(r.width * s), Math.round(r.height * s))
    const ctx = canvas.getContext('2d')
    ctx.drawImage(img, r.x, r.y, r.width, r.height, 0, 0, canvas.width, canvas.height)
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height)
    processPixels(data.data, !flag('no-enhance'))
    ctx.putImageData(data, 0, 0)
    return canvas
  }
  return recognizePage(
    img.width,
    img.height,
    true,
    (r, s) => {
      return draw(r, s).toBuffer('image/png')
    },
    async (png, next) => {
      await setMode(next)
      return (await worker.recognize(png, {}, { blocks: true, text: false })).data.blocks ?? []
    },
    (r) => draw(r, 1).getContext('2d').getImageData(0, 0, r.width, r.height).data,
  )
}

mkdirSync('fixtures/ocr', { recursive: true })
if (flag('extra')) {
  // Manual cases without expected files.
  for (const f of readdirSync('fixtures/images/extra', { recursive: true }).map(String).filter((n) => n.endsWith('.png'))) {
    const out = `fixtures/ocr/extra/${f.replace('.png', '.json')}`
    mkdirSync(dirname(out), { recursive: true })
    writeFileSync(out, JSON.stringify(await ocr(`fixtures/images/extra/${f}`), null, 1) + '\n')
  }
  await worker.terminate()
  rmSync(langPath, { recursive: true, force: true })
  process.exit()
}
const started = Date.now()
const sets: [string, string[]][] = [
  ['post-he', ['post-he.png']],
  ['chat-he', ['chat-he.png']],
  ['chat-he-2', ['chat-he-2.png']],
  ['job', readdirSync('fixtures/images/job').sort().map((f) => `job/${f}`)],
]
for (const [name, files] of sets) {
  const missing = files.filter((f) => !existsSync(`fixtures/images/${f}`))
  if (missing.length) {
    console.log(`${name}: SKIPPED, missing ${missing.join(', ')}`)
    continue
  }
  const pages: OcrPage[] = []
  for (const f of files) {
    const page = await ocr(`fixtures/images/${f}`)
    pages.push(page)
    if (!flag('dry')) writeFileSync(`fixtures/ocr/${f.split('/').pop()!.replace('.png', '.json')}`, JSON.stringify(page, null, 1) + '\n')
  }
  const { score, weak } = accuracy(`fixtures/expected/${name}.txt`, pages)
  console.log(`${name}: ${(score * 100).toFixed(2)}%, lines under 95%: ${weak.length}`)
  for (const w of weak) console.log(`   (${w.errors} errors) ${w.line.slice(0, 90)}`)
}
console.log(`${model}: ${((Date.now() - started) / 1000).toFixed(1)}s`)
await worker.terminate()
rmSync(langPath, { recursive: true, force: true })
