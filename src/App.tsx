import Box from '@mui/material/Box'
import { lazy, Suspense, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Drop } from './components/Drop'
import { Header } from './components/Header'
import { Upload } from './components/Upload'
import { usePasteAndDrop } from './hooks/usePasteAndDrop'
import { loadCore, useScan } from './store/scan'

const workspace = () => import('./components/Workspace')
const Workspace = lazy(workspace)
const Toasts = lazy(() => import('./components/Toasts'))
const SettingsSheet = lazy(() => import('./components/SettingsSheet'))
const HistorySheet = lazy(() => import('./components/HistorySheet'))

const IDLE_MS = 2500

export function App() {
  const { t } = useTranslation()
  const empty = useScan((s) => s.status === 'empty' || s.shortcut)
  const hasToast = useScan((s) => s.toast !== null || s.removed !== null || s.cleared !== null)
  const [toasts, setToasts] = useState(false)
  // A sheet is loaded when it is first opened, and stays for its closing animation.
  const [sheet, setSheet] = useState<'settings' | 'history' | null>(null)
  const [used, setUsed] = useState({ settings: false, history: false })
  usePasteAndDrop()
  if (hasToast && !toasts) setToasts(true)

  const open = (name: 'settings' | 'history') => {
    setUsed((u) => ({ ...u, [name]: true }))
    setSheet(name)
  }

  useEffect(() => {
    void useScan.getState().restore()
    // Everything the first image needs, after the first paint.
    const preload = () => {
      void workspace().catch(() => {})
      void loadCore().then((core) => core.warmUp(), () => {})
    }
    const timer = setTimeout(() => ('requestIdleCallback' in window ? requestIdleCallback(preload) : preload()), IDLE_MS)
    return () => clearTimeout(timer)
  }, [])

  return (
    <>
      <div className="living-bg" aria-hidden="true">
        <i />
        <i />
      </div>
      <Box
        sx={{
          minHeight: '100dvh',
          display: 'flex',
          flexDirection: 'column',
          maxWidth: 1100,
          mx: 'auto',
          pt: 'env(safe-area-inset-top)',
          pl: 'calc(16px + env(safe-area-inset-left))',
          pr: 'calc(16px + env(safe-area-inset-right))',
          pb: empty ? 'env(safe-area-inset-bottom)' : 0,
        }}
      >
        <Header onSettings={() => open('settings')} onHistory={() => open('history')} />
        <main key={empty ? 'empty' : 'scan'} className={empty ? undefined : 'fade-in'} style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          {empty ? (
            <Upload />
          ) : (
            <Suspense fallback={<Box role="status" aria-label={t('status.loadingModel')} sx={{ m: 'auto' }}><Drop size={72} filling /></Box>}>
              <Workspace />
            </Suspense>
          )}
        </main>
      </Box>
      <Suspense>
        {toasts && <Toasts />}
        {used.settings && <SettingsSheet open={sheet === 'settings'} onClose={() => setSheet(null)} />}
        {used.history && <HistorySheet open={sheet === 'history'} onClose={() => setSheet(null)} />}
      </Suspense>
    </>
  )
}
