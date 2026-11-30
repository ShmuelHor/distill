import { Alert, Button } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { useScan } from '../store/scan'

/** Asks before a new result replaces what the user typed. */
export function EditNotice() {
  const { t } = useTranslation()
  const { pending, undoEdit, applyPending, keepEdits, undoChoice } = useScan()
  if (!pending && !undoEdit) return null
  return (
    <Alert
      severity="warning"
      role="status"
      sx={{ mb: 1.5, flexWrap: 'wrap' }}
      action={
        pending ? (
          <>
            <Button size="small" color="inherit" onClick={applyPending} sx={{ minHeight: 44 }}>{t('edited.update')}</Button>
            <Button size="small" color="inherit" onClick={keepEdits} sx={{ minHeight: 44 }}>{t('edited.keep')}</Button>
          </>
        ) : (
          <Button size="small" color="inherit" onClick={undoChoice} sx={{ minHeight: 44 }}>{t('actions.undo')}</Button>
        )
      }
    >
      {t(pending ? 'edited.notice' : `edited.${undoEdit!.key}`)}
    </Alert>
  )
}
