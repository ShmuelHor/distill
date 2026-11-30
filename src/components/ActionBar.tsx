import Check from '@mui/icons-material/Check'
import FileDownloadOutlined from '@mui/icons-material/FileDownloadOutlined'
import IosShare from '@mui/icons-material/IosShare'
import ContentCopy from '@mui/icons-material/ContentCopy'
import RestartAlt from '@mui/icons-material/RestartAlt'
import { Box, Button, IconButton } from '@mui/material'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { copyText } from '../hooks/copy'
import { usePrompt } from '../hooks/usePrompt'
import { useScan } from '../store/scan'
import { useSettings } from '../store/settings'
import { tokens } from '../theme/tokens'

export function ActionBar() {
  const { t } = useTranslation()
  const { status, text: clean, original, showOriginal, detected, finished, reset, showToast } = useScan()
  const [pulse, setPulse] = useState(false)
  const text = showOriginal ? original : clean
  const prompt = usePrompt().text
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const value = prompt ? `${prompt}\n\n${text}` : text
  const onCopy = () => {
    void copyText(value).then((ok) => {
      if (!ok) return showToast('error.copyFailed')
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 2000)
    })
  }

  const ready = status === 'done' && text.trim() !== ''
  const done = useRef(finished)
  useEffect(() => {
    if (!ready || done.current === finished) return
    done.current = finished
    if (!useSettings.getState().autoCopy) return
    // iOS may refuse without a tap. The fallback would steal the focus, so it isn't used here.
    const copying = navigator.clipboard?.writeText(value) ?? Promise.reject(new Error())
    copying.then(() => setCopied(true), () => setPulse(true))
    const end = setTimeout(() => {
      setCopied(false)
      setPulse(false)
    }, 2000)
    return () => clearTimeout(end)
  }, [ready, finished, value])

  const onShare = () => void navigator.share({ text }).catch(() => {})
  const onDownload = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    const d = new Date()
    const two = (x: number) => String(x).padStart(2, '0')
    a.download = `distill-${detected}-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}.txt`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
    showToast('toast.downloaded')
  }
  const icon = { width: 54, height: 54, flexShrink: 0, border: `1px solid ${tokens.border}`, borderRadius: '12px' }

  return (
    <Box
      sx={{
        position: 'sticky',
        bottom: 0,
        zIndex: 10,
        mt: 2,
        mx: -2,
        px: 2,
        pt: 1.5,
        pb: 'calc(12px + env(safe-area-inset-bottom))',
        background: 'rgba(11,13,18,.82)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        borderTop: `1px solid ${tokens.border}`,
        display: 'flex',
        gap: 1.5,
      }}
    >
      {ready && (
        <Button
          className={pulse ? 'shine pulse' : 'shine'}
          fullWidth
          onClick={onCopy}
          aria-live="polite"
          sx={{
            minHeight: 54,
            color: '#fff',
            background: tokens.bubble,
            textShadow: '0 1px 2px rgba(0,0,0,.45)',
            transition: 'box-shadow .25s',
            boxShadow: copied ? `${tokens.glow}, 0 0 28px rgba(0,212,200,.45)` : 'none',
          }}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={copied ? 'copied' : 'copy'}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ duration: 0.12 }}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
            >
              {copied ? <Check /> : <ContentCopy />}
              {t(copied ? 'actions.copied' : prompt ? 'actions.copyForClaude' : 'actions.copy')}
            </motion.span>
          </AnimatePresence>
        </Button>
      )}
      {!ready && <Box sx={{ flex: 1 }} />}
      {ready && typeof navigator.share === 'function' && (
        <IconButton onClick={onShare} aria-label={t('actions.share')} sx={icon}>
          <IosShare />
        </IconButton>
      )}
      {ready && (
        <IconButton onClick={onDownload} aria-label={t('actions.download')} sx={icon}>
          <FileDownloadOutlined />
        </IconButton>
      )}
      <IconButton onClick={reset} aria-label={t('actions.reset')} sx={icon}>
        <RestartAlt />
      </IconButton>
    </Box>
  )
}
