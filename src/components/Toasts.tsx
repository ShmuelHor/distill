import { Alert, Button, Snackbar } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { UNDO_MS, useScan } from '../store/scan'

const above = { mb: 'calc(84px + env(safe-area-inset-bottom))' }
const GOOD = ['status.resumed', 'toast.downloaded', 'toast.allDeleted']

export default function Toasts() {
  const { t } = useTranslation()
  const { toast, removed, cleared, undo, dropRemoved, undoReset, dropCleared, showToast } = useScan()
  return (
    <>
      <Snackbar open={toast !== null} autoHideDuration={4000} onClose={(_, reason) => reason !== 'clickaway' && showToast(null)} sx={{ mb: removed || cleared ? 'calc(150px + env(safe-area-inset-bottom))' : above.mb }}>
        <Alert role="status" aria-live="polite" severity={toast && GOOD.includes(toast) ? 'success' : 'warning'} variant="standard" onClose={() => showToast(null)} closeText={t('actions.close')}>
          {toast && t(toast)}
        </Alert>
      </Snackbar>
      <Snackbar
        key={removed ? `r${removed.item.id}` : 'r'}
        open={removed !== null}
        autoHideDuration={UNDO_MS}
        onClose={(_, reason) => reason === 'timeout' && dropRemoved()}
        message={t('batch.removed')}
        action={<Button size="small" onClick={undo}>{t('actions.undo')}</Button>}
        sx={above}
      />
      <Snackbar
        key={cleared ? `c${cleared.session}` : 'c'}
        open={cleared !== null}
        autoHideDuration={UNDO_MS}
        onClose={(_, reason) => reason === 'timeout' && dropCleared()}
        message={t('batch.cleared')}
        action={<Button size="small" onClick={undoReset}>{t('actions.undo')}</Button>}
        sx={above}
      />
    </>
  )
}
