import { Button, FormControlLabel, Stack, Switch, TextField, Typography } from '@mui/material'
import { MotionConfig } from 'motion/react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { setLang } from '../i18n'
import { deleteEverything } from '../store/scan'
import { defaultSettings, useSettings } from '../store/settings'
import { Segmented } from './Segmented'
import { Sheet } from './Sheet'

const KEYS = [
  'autoCrop', 'enhance', 'dedupe', 'cleanNoise', 'lean', 'stripHashtags', 'includeMediaText', 'chatTimes',
  'promptDefault', 'autoCopy', 'historyEnabled', 'debug',
] as const
const TYPES = ['job', 'chat', 'post'] as const
const CONFIRM_MS = 5000

export default function SettingsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const settings = useSettings()
  const [confirm, setConfirm] = useState(false)

  useEffect(() => {
    if (!confirm) return
    const timer = setTimeout(() => setConfirm(false), CONFIRM_MS)
    return () => clearTimeout(timer)
  }, [confirm])

  const onDelete = () => {
    if (!confirm) return setConfirm(true)
    setConfirm(false)
    onClose()
    void deleteEverything(() => useSettings.setState(defaultSettings))
  }

  return (
    <MotionConfig reducedMotion="user">
    <Sheet title={t('settings.title')} open={open} onClose={onClose}>
      <Typography sx={{ mb: 1 }}>{t('settings.language')}</Typography>
      <Segmented
        label={t('settings.language')}
        value={i18n.language === 'he' ? 'he' : 'en'}
        options={[{ value: 'he', label: 'עברית' }, { value: 'en', label: 'English' }]}
        onChange={setLang}
      />
      <Stack>
        {KEYS.map((k) => (
          <FormControlLabel
            key={k}
            labelPlacement="start"
            label={t(`settings.${k}`)}
            control={<Switch checked={settings[k]} onChange={(e) => settings.update({ [k]: e.target.checked })} />}
            sx={{ mx: 0, minHeight: 52, justifyContent: 'space-between' }}
          />
        ))}
      </Stack>
      <Typography sx={{ mt: 1, mb: 1 }}>{t('settings.copyFormat')}</Typography>
      <Segmented
        label={t('settings.copyFormat')}
        value={settings.copyFormat}
        options={(['readable', 'compact'] as const).map((v) => ({ value: v, label: t(`copyFormat.${v}`) }))}
        onChange={(copyFormat) => settings.update({ copyFormat })}
      />
      <TextField
        fullWidth
        label={t('settings.myName')}
        value={settings.myName}
        onChange={(e) => settings.update({ myName: e.target.value })}
        slotProps={{ htmlInput: { dir: 'auto', style: { fontSize: 16 } } }}
        sx={{ mt: 2 }}
      />
      <Typography component="h3" sx={{ fontWeight: 500, mt: 3, mb: 1.5 }}>
        {t('prompt.edit')}
      </Typography>
      <Stack spacing={2}>
        {TYPES.map((k) => (
          <TextField
            key={k}
            fullWidth
            multiline
            label={t(`type.${k}`)}
            value={settings.prompts[k] ?? t(`prompt.${k}`)}
            onChange={(e) => settings.update({ prompts: { ...settings.prompts, [k]: e.target.value } })}
            slotProps={{ htmlInput: { dir: 'auto', style: { fontSize: 16 } } }}
          />
        ))}
      </Stack>
      <Button color="error" variant="outlined" onClick={onDelete} aria-live="polite" sx={{ mt: 3, flexShrink: 0 }}>
        {t(confirm ? 'settings.deleteAllConfirm' : 'settings.deleteAll')}
      </Button>
    </Sheet>
    </MotionConfig>
  )
}
