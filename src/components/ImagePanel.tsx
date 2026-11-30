import { Box, Button, LinearProgress, Paper, Skeleton, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { useScan } from '../store/scan'
import { useSettings } from '../store/settings'
import { Drop } from './Drop'
import { tokens } from '../theme/tokens'

function exportJson(data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'distill-ocr.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** The screenshot, with the scan progress or the debug boxes on top. */
export function ImagePanel() {
  const { t } = useTranslation()
  const { items, selectedId, status, progress, keepOpen } = useScan()
  const debug = useSettings((s) => s.debug)
  const working = status === 'working'
  const current = items.findIndex((i) => i.state === 'processing')
  const item = (working ? items[current] : undefined) ?? items.find((i) => i.id === selectedId)
  if (!item) return null
  const { url, page } = item
  const scanned = items.filter((i) => i.state === 'done' || i.state === 'error').length
  const showDebug = debug && !working && page !== null

  return (
    <Paper sx={{ p: 1.5, overflow: 'hidden' }}>
      <Box sx={{ position: 'relative', mx: 'auto', width: 'fit-content', borderRadius: 1.5, overflow: 'hidden' }}>
        <Box
          component="img"
          src={url}
          alt={t('a11y.preview')}
          sx={{ display: 'block', maxWidth: '100%', maxHeight: showDebug ? 'none' : working ? '46dvh' : { xs: 160, md: '70dvh' } }}
        />
        {working && <div aria-hidden className="scan-band" />}
        {showDebug && (
          <svg viewBox={`0 0 ${page.width} ${page.height}`} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
            {page.lines.map((l, i) => {
              const color = l.confidence >= 85 ? tokens.success : l.confidence >= 60 ? '#F59E0B' : tokens.error
              return (
                <g key={i}>
                  <rect x={l.bbox.x0} y={l.bbox.y0} width={l.bbox.x1 - l.bbox.x0} height={l.bbox.y1 - l.bbox.y0} fill="none" stroke={color} strokeWidth={3} />
                  <text x={page.width / 2} y={l.bbox.y0 - 2} fontSize={22} fill={color} textAnchor="middle" stroke="#000" strokeWidth={5} paintOrder="stroke">
                    {`${l.confidence} ${l.text}`}
                  </text>
                </g>
              )
            })}
          </svg>
        )}
      </Box>
      {working && (
        <Box role="status" sx={{ mt: 2 }}>
          {items.length > 1 && (
            <Typography sx={{ textAlign: 'center' }}>
              {t('status.batch', { current: Math.min(scanned + 1, items.length), total: items.length })}
            </Typography>
          )}
          <Typography sx={{ mb: 1, textAlign: 'center' }}>
            {t(`status.${progress.key}`, { percent: progress.percent })}
          </Typography>
          {progress.key !== 'recognizing' && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 1.5 }}>
              <Drop size={40} filling />
              <Box sx={{ flex: 1 }}>
                <Skeleton animation="wave" />
                <Skeleton animation="wave" width="70%" />
              </Box>
            </Box>
          )}
          <LinearProgress
            aria-label={t('status.recognizing', { percent: progress.percent })}
            variant={progress.key === 'recognizing' ? 'determinate' : 'indeterminate'}
            value={progress.percent}
            sx={{ height: 6, borderRadius: 3, '& .MuiLinearProgress-bar': { background: tokens.gradient } }}
          />
          {keepOpen && (
            <Typography color="textSecondary" sx={{ mt: 1, textAlign: 'center', fontSize: 14 }}>
              {t('status.keepOpen')}
            </Typography>
          )}
        </Box>
      )}
      {showDebug && (
        <Button fullWidth color="inherit" onClick={() => exportJson(page)} sx={{ mt: 1 }}>
          {t('debug.export')}
        </Button>
      )}
    </Paper>
  )
}
