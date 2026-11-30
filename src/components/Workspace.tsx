import { Box, Button, Paper, Stack, Typography } from '@mui/material'
import { MotionConfig, motion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import { isText, useScan } from '../store/scan'
import { ActionBar } from './ActionBar'
import { Drop } from './Drop'
import { ImagePanel } from './ImagePanel'
import { Result } from './Result'
import { Strip } from './Strip'

/** The screen once there are images. Loaded with the first one, or on idle. */
export default function Workspace() {
  const { t } = useTranslation()
  const { status, items, retry } = useScan()
  const errorKey = items.find((i) => i.errorKey)?.errorKey
  const pasted = isText(items)
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}>
      <Box
        sx={{
          flex: 1,
          display: 'grid',
          gap: 2,
          alignItems: 'start',
          alignContent: 'start',
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: status === 'working' || pasted ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) minmax(0, 1fr)' },
        }}
      >
        <motion.div layout="position" style={{ minWidth: 0 }}>
          {!pasted && <Strip />}
          {!pasted && <ImagePanel />}
          {pasted && status === 'working' && <Box role="status" aria-label={t('status.ordering')} sx={{ display: 'grid', placeItems: 'center', p: 6 }}><Drop size={72} filling /></Box>}
        </motion.div>
        {status === 'done' && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} style={{ minWidth: 0 }}>
            <Result />
          </motion.div>
        )}
        {status === 'error' && errorKey && (
          <Paper role="alert" sx={{ p: 3 }}>
            <Stack spacing={2}>
              <Typography>{t(errorKey)}</Typography>
              <Button variant="outlined" onClick={() => retry()}>
                {t('actions.retry')}
              </Button>
            </Stack>
          </Paper>
        )}
      </Box>
      <ActionBar />
    </MotionConfig>
  )
}
