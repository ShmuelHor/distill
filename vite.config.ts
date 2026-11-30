import { copyFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import basicSsl from '@vitejs/plugin-basic-ssl'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const version: string = JSON.parse(readFileSync('node_modules/tesseract.js/package.json', 'utf8')).version

/** Copies everything Tesseract loads at runtime, so nothing comes from a CDN. */
function copyTesseract() {
  const out = `public/tesseract/v${version}`
  rmSync('public/tesseract', { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  copyFileSync('node_modules/tesseract.js/dist/worker.min.js', `${out}/worker.min.js`)
  for (const v of ['', '-simd', '-relaxedsimd']) {
    const f = `tesseract-core${v}-lstm.wasm.js`
    copyFileSync(`node_modules/tesseract.js-core/${f}`, `${out}/${f}`)
  }
  for (const l of ['heb', 'eng']) {
    const f = `${l}.traineddata.gz`
    copyFileSync(`node_modules/@tesseract.js-data/${l}/4.0.0_best_int/${f}`, `${out}/${f}`)
  }
}

/** The same security headers in `vite preview` as on Netlify. */
const headers = Object.fromEntries(
  readFileSync('public/_headers', 'utf8')
    .split('\n\n')[0]
    .split('\n')
    .slice(1)
    .filter(Boolean)
    .map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]),
)

export default defineConfig(({ mode, isPreview }) => {
  if (mode !== 'test' && !isPreview) copyTesseract()
  return {
    plugins: [react(), ...(mode === 'https' ? [basicSsl()] : [])],
    define: { __TESSERACT_VERSION__: JSON.stringify(version) },
    preview: { headers },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: 'react', test: /node_modules[\\/](?:react|react-dom|scheduler|use-sync-external-store)[\\/]/ },
              { name: 'motion', test: /node_modules[\\/](?:motion|framer-motion|motion-dom|motion-utils)[\\/]/ },
              // What the first screen needs. Rollup puts the other components beside the parts that use them.
              { name: 'mui', test: /node_modules[\\/](?:@emotion|stylis|@mui[\\/](?:system|styled-engine|utils|private-theming))[\\/]/ },
            ],
          },
        },
      },
    },
    test: { include: ['src/**/*.test.ts'] },
  }
})
