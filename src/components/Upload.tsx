import ContentPasteGo from '@mui/icons-material/ContentPasteGo'
import ContentPaste from '@mui/icons-material/ContentPaste'
import PhotoCameraOutlined from '@mui/icons-material/PhotoCameraOutlined'
import PhotoLibraryOutlined from '@mui/icons-material/PhotoLibraryOutlined'
import Button from '@mui/material/Button'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useScan } from '../store/scan'
import { tokens } from '../theme/tokens'

export function Upload() {
  const { t } = useTranslation()
  const add = useScan((s) => s.add)
  const pasteText = useScan((s) => s.pasteText)
  const shortcut = useScan((s) => s.shortcut)
  const leaveShortcut = useScan((s) => s.leaveShortcut)
  const waiting = useScan((s) => s.items.length > 0)
  const showToast = useScan((s) => s.showToast)
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  const pointer = useMediaQuery('(hover: hover) and (pointer: fine)')

  const [dragging, setDragging] = useState(false)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    // dragover repeats while something is dragged; dragleave also fires between children.
    const over = () => {
      setDragging(true)
      clearTimeout(timer)
      timer = setTimeout(() => setDragging(false), 200)
    }
    window.addEventListener('dragover', over)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('dragover', over)
    }
  }, [])

  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    add([...(e.target.files ?? [])])
    e.target.value = '' // allows choosing the same file again
  }

  const onPaste = async () => {
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((x) => x.startsWith('image/'))
        if (type) return add([new File([await item.getType(type)], 'pasted', { type })])
      }
    } catch {
      // Denied or dismissed: same message as an empty clipboard.
    }
    showToast('error.pasteEmpty')
  }

  // iOS gives the clipboard only to a tap.
  const onPasteText = async () => {
    let text = ''
    try {
      text = await navigator.clipboard.readText()
    } catch {
      // Denied, dismissed or not HTTPS: same message as an empty clipboard.
    }
    void pasteText(text)
  }

  const primary = { color: '#fff', background: tokens.bubble, boxShadow: tokens.glow, textShadow: '0 1px 2px rgba(0,0,0,.45)' }
  const secondary = { minHeight: 56, borderColor: tokens.border }

  return (
    <Stack spacing={3} sx={{ py: { xs: 5, md: 8 }, width: '100%', maxWidth: 520, mx: 'auto' }}>
      <Stack spacing={1} sx={{ textAlign: 'center' }}>
        <Typography component="h2" sx={{ fontSize: 30, fontWeight: 700, lineHeight: 1.25 }}>
          {t(shortcut ? 'upload.shortcutTitle' : 'upload.emptyTitle')}
        </Typography>
        <Typography color="textSecondary">{t(shortcut ? 'upload.shortcutBody' : 'upload.emptyBody')}</Typography>
      </Stack>
      <Paper className={dragging ? 'dropzone dragging' : 'dropzone'} sx={{ p: 2 }}>
        <span className="ring" aria-hidden="true" />
        <Stack spacing={1.5}>
          {shortcut && (
            <Button size="large" onClick={onPasteText} startIcon={<ContentPasteGo />} sx={{ ...primary, minHeight: 88, fontSize: 20 }}>
              {t('upload.pasteText')}
            </Button>
          )}
          <Button
            size="large"
            onClick={() => gallery.current?.click()}
            startIcon={<PhotoLibraryOutlined />}
            variant={shortcut ? 'outlined' : undefined}
            color={shortcut ? 'inherit' : undefined}
            sx={shortcut ? secondary : { ...primary, minHeight: 60 }}
          >
            {t('upload.gallery')}
          </Button>
          <Button size="large" variant="outlined" color="inherit" onClick={() => camera.current?.click()} startIcon={<PhotoCameraOutlined />} sx={{ minHeight: 56, borderColor: tokens.border }}>
            {t('upload.camera')}
          </Button>
          {typeof navigator.clipboard?.read === 'function' && (
            <Button size="large" variant="outlined" color="inherit" onClick={onPaste} startIcon={<ContentPaste />} sx={{ minHeight: 56, borderColor: tokens.border }}>
              {t('upload.paste')}
            </Button>
          )}
          {!shortcut && typeof navigator.clipboard?.readText === 'function' && (
            <Button size="large" variant="outlined" color="inherit" onClick={onPasteText} startIcon={<ContentPasteGo />} sx={secondary}>
              {t('upload.pasteText')}
            </Button>
          )}
          {shortcut && waiting && (
            <Button color="inherit" onClick={leaveShortcut} sx={{ minHeight: 44 }}>
              {t('upload.lastResult')}
            </Button>
          )}
        </Stack>
      </Paper>
      {pointer && (
        <Typography color="textSecondary" sx={{ textAlign: 'center', fontSize: 14 }}>
          {t('upload.title')} {t('upload.hint')}
        </Typography>
      )}
      <input ref={camera} hidden type="file" accept="image/*" capture="environment" onChange={onPick} />
      <input ref={gallery} hidden multiple type="file" accept="image/*" onChange={onPick} aria-label={t('upload.ariaLabel')} />
    </Stack>
  )
}
