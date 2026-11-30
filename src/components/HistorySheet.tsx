import ArticleOutlined from '@mui/icons-material/ArticleOutlined'
import ChatOutlined from '@mui/icons-material/ChatOutlined'
import ContentCopy from '@mui/icons-material/ContentCopy'
import DeleteOutline from '@mui/icons-material/DeleteOutlined'
import WorkOutline from '@mui/icons-material/WorkOutlined'
import { Box, Button, ButtonBase, IconButton, Typography } from '@mui/material'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { copyText } from '../hooks/copy'
import { useHistory, type Entry } from '../store/history'
import { UNDO_MS, useScan } from '../store/scan'
import { tokens } from '../theme/tokens'
import { Sheet } from './Sheet'

const ICONS = { post: ArticleOutlined, job: WorkOutline, chat: ChatOutlined }
const SWIPE = 110

function relative(date: number, lang: string): string {
  const f = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' })
  const minutes = Math.round((date - Date.now()) / 60_000)
  if (minutes > -60) return f.format(minutes, 'minute')
  if (minutes > -60 * 24) return f.format(Math.round(minutes / 60), 'hour')
  return f.format(Math.round(minutes / 60 / 24), 'day')
}

function Row({ entry: e, onOpen }: { entry: Entry; onOpen: () => void }) {
  const { t, i18n } = useTranslation()
  const remove = useHistory((s) => s.remove)
  const Icon = ICONS[e.type]
  const n = new Intl.NumberFormat(i18n.language)
  return (
    <motion.li
      layout
      drag="x"
      dragDirectionLock
      dragSnapToOrigin
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.7}
      // The sheet's own swipe must not move with the row.
      onTouchMove={(ev) => ev.stopPropagation()}
      onDragEnd={(_, info) => Math.abs(info.offset.x) > SWIPE && remove(e.id)}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ type: 'spring', stiffness: 400, damping: 32 }}
      style={{ listStyle: 'none', display: 'flex', alignItems: 'center', marginBottom: 8, borderRadius: 14, border: `1px solid ${tokens.border}`, background: tokens.paper }}
    >
      <ButtonBase onClick={onOpen} sx={{ flex: 1, minWidth: 0, justifyContent: 'flex-start', gap: 1.5, p: 1.5, borderRadius: '14px', textAlign: 'start' }}>
        <Icon titleAccess={t(`type.${e.type}`)} sx={{ color: tokens.textDim }} />
        <Box sx={{ minWidth: 0 }}>
          {/* The direction of the title decides which end is cut. `left` mirrors with the layout. */}
          <Typography noWrap dir="auto" sx={{ textAlign: 'left' }}>
            {e.title}
          </Typography>
          <Typography color="textSecondary" sx={{ fontSize: 13 }}>
            {relative(e.date, i18n.language)} · <bdi>{t('result.tokens', { tokens: n.format(e.tokens) })}</bdi>
          </Typography>
        </Box>
      </ButtonBase>
      <CopyButton text={e.text} />
      <IconButton onClick={() => remove(e.id)} aria-label={`${t('history.delete')}: ${e.title}`}>
        <DeleteOutline />
      </IconButton>
    </motion.li>
  )
}

function CopyButton({ text }: { text: string }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const copy = () => {
    void copyText(text).then((ok) => {
      if (!ok) return useScan.getState().showToast('error.copyFailed')
      setCopied(true)
      timer.current = setTimeout(() => setCopied(false), 1500)
    })
  }
  return (
    <IconButton onClick={copy} color={copied ? 'success' : 'default'} aria-label={t(copied ? 'actions.copied' : 'actions.copy')}>
      <ContentCopy />
    </IconButton>
  )
}

export default function HistorySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const { entries, deleted, clear, undo, dropDeleted } = useHistory()
  const [openId, setOpenId] = useState<string | null>(null)
  const entry = entries.find((e) => e.id === openId)

  useEffect(() => {
    if (!deleted) return
    const timer = setTimeout(dropDeleted, UNDO_MS)
    return () => clearTimeout(timer)
  }, [deleted, dropDeleted])

  return (
    <MotionConfig reducedMotion="user">
      <Sheet
        title={t('history.title')}
        open={open}
        onClose={() => {
          setOpenId(null)
          onClose()
        }}
      >
        {entry ? (
          <>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <Button color="inherit" onClick={() => setOpenId(null)}>
                {t('history.back')}
              </Button>
              <CopyButton text={entry.text} />
            </Box>
            <Box dir="auto" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', overflowY: 'auto', lineHeight: 1.6, userSelect: 'text' }}>
              {entry.text}
            </Box>
          </>
        ) : (
          <>
            {entries.length === 0 && !deleted && <Typography color="textSecondary">{t('history.empty')}</Typography>}
            {entries.length > 0 && (
              <Typography color="textSecondary" sx={{ fontSize: 14, mb: 1 }}>
                {t('history.items', { count: entries.length })}
              </Typography>
            )}
            <Box component="ul" sx={{ p: 0, m: 0, overflowX: 'clip' }}>
              <AnimatePresence initial={false}>
                {entries.map((e) => (
                  <Row key={e.id} entry={e} onOpen={() => setOpenId(e.id)} />
                ))}
              </AnimatePresence>
            </Box>
            <Box aria-live="polite">
              {deleted && (
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  {t('history.deleted')}
                  <Button onClick={undo}>{t('actions.undo')}</Button>
                </Box>
              )}
            </Box>
            {entries.length > 0 && (
              <Button color="inherit" onClick={clear}>
                {t('history.clearAll')}
              </Button>
            )}
          </>
        )}
      </Sheet>
    </MotionConfig>
  )
}
