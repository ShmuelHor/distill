import History from '@mui/icons-material/History'
import SettingsOutlined from '@mui/icons-material/SettingsOutlined'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import { useTranslation } from 'react-i18next'
import { setLang } from '../i18n'
import { tokens } from '../theme/tokens'
import { Drop } from './Drop'

export function Header({ onSettings, onHistory }: { onSettings: () => void; onHistory: () => void }) {
  const { t, i18n } = useTranslation()
  const other = i18n.language === 'he' ? 'en' : 'he'
  return (
    <Box component="header" sx={{ display: 'flex', alignItems: 'center', gap: 1.25, py: 1.5 }}>
      <Drop />
      <Typography component="h1" dir="ltr" sx={{ fontSize: 22, fontWeight: 700, background: tokens.gradient, backgroundClip: 'text', color: 'transparent' }}>
        {t('app.name')}
      </Typography>
      <Box sx={{ flex: 1 }} />
      <Button color="inherit" lang={other} onClick={() => setLang(other)} aria-label={`${t('lang.toggle')} – ${t('lang.toggleAria')}`} sx={{ minWidth: 44, minHeight: 44 }}>
        {t('lang.toggle')}
      </Button>
      <IconButton onClick={onHistory} aria-label={t('actions.history')}>
        <History />
      </IconButton>
      <IconButton onClick={onSettings} aria-label={t('actions.settings')}>
        <SettingsOutlined />
      </IconButton>
    </Box>
  )
}
