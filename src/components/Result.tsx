import { Alert, Chip, InputBase, Menu, MenuItem, Paper, Stack, Typography } from '@mui/material'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { usePrompt } from '../hooks/usePrompt'
import { savedPercent, textTokens } from '../pipeline/tokens'
import { useCountUp } from '../hooks/useCountUp'
import { EditNotice } from './EditNotice'
import { Segmented } from './Segmented'
import { ChatView } from './ChatView'
import { whoIsMe } from '../pipeline/formats/chatView'
import { isText, useScan } from '../store/scan'
import { useSettings } from '../store/settings'

const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } }
const TYPES = ['post', 'job', 'chat'] as const
const PROMPTS = ['none', 'job', 'chat', 'post'] as const
const chip = { minHeight: 44, borderRadius: 999 }

export function Result() {
  const { t, i18n } = useTranslation()
  const {
    items, finished, text: clean, original, showOriginal, detected, cutOff, lean: leanChoice, confidence,
    chat, view, edited, setView, setText, setLean, setPrompt, toggleOriginal,
  } = useScan()
  const { type, lean: leanDefault, update } = useSettings()
  const { kind } = usePrompt()
  const [menu, setMenu] = useState<HTMLElement | null>(null)
  const bubbles = chat !== null && view === 'chat' && !showOriginal
  const text = showOriginal ? original : clean
  const lean = leanChoice ?? leanDefault
  const pages = items.flatMap((i) => i.page ?? [])
  const who = chat && !showOriginal ? whoIsMe(chat) : []
  const pasted = isText(items)
  const tokens = textTokens(text)
  const chars = useCountUp([...text].length)
  const shownTokens = useCountUp(tokens)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches
    ref.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' })
  }, [finished])

  const n = new Intl.NumberFormat(i18n.language)

  return (
    <Paper ref={ref} sx={{ p: 2, scrollMarginTop: 16 }}>
      <Typography component="h2" sx={{ fontWeight: 500, mb: 1 }}>
        {t('result.title')}
      </Typography>
      {items.every((i) => !i.page?.lines.length) ? (
        <Typography color="textSecondary">{t('result.empty')}</Typography>
      ) : (
        <>
          <Segmented
            label={t('type.label')}
            value={type}
            options={(['auto', ...TYPES] as const).map((v) => ({ value: v, label: t(`type.${v}`) }))}
            onChange={(v) => update({ type: v })}
          />
          <Stack direction="row" useFlexGap sx={{ gap: 1, flexWrap: 'wrap', mb: 1.5 }}>
            <Chip
              label={t('type.detected', { type: t(`type.${detected}`) })}
              onClick={() => update({ type: TYPES[(TYPES.indexOf(detected) + 1) % TYPES.length] })}
              sx={chip}
            />
            <Chip
              label={`${t('prompt.label')}: ${kind === 'none' ? t('prompt.none') : t(`type.${kind}`)}`}
              aria-haspopup="menu"
              color={kind === 'none' ? 'default' : 'primary'}
              variant="outlined"
              onClick={(e) => setMenu(e.currentTarget)}
              sx={chip}
            />
            {detected === 'job' && (
              <Chip
                label={t('result.lean')}
                title={t('result.leanHint')}
                aria-pressed={lean}
                color={lean ? 'primary' : 'default'}
                variant={lean ? 'filled' : 'outlined'}
                onClick={() => setLean(!lean)}
                sx={chip}
              />
            )}
            <Chip label={t(showOriginal ? 'result.showClean' : 'result.showOriginal')} variant="outlined" onClick={toggleOriginal} sx={chip} />
          </Stack>
          <Menu anchorEl={menu} open={menu !== null} onClose={() => setMenu(null)}>
            {PROMPTS.map((p) => (
              <MenuItem
                key={p}
                selected={p === kind}
                onClick={() => {
                  setPrompt(p)
                  setMenu(null)
                }}
              >
                {t(p === 'none' ? 'prompt.none' : `type.${p}`)}
              </MenuItem>
            ))}
          </Menu>
          {cutOff && (
            <Alert severity="info" sx={{ mb: 1.5 }}>
              {t(detected === 'job' ? 'result.expandJob' : 'result.expandPost')}
            </Alert>
          )}
          {chat && (
            <Segmented
              label={t('view.label')}
              value={showOriginal ? null : view}
              options={(['chat', 'text'] as const).map((v) => ({ value: v, label: t(`view.${v}`) }))}
              onChange={setView}
            />
          )}
          <EditNotice />
          {who.length > 0 && (
            <Stack role="group" aria-label={t('chat.whoAreYou')} direction="row" useFlexGap sx={{ gap: 1, flexWrap: 'wrap', alignItems: 'center', mb: 1.5 }}>
              <Typography>{t('chat.whoAreYou')}</Typography>
              {who.map((name) => (
                <Chip key={name} label={<bdi>{name}</bdi>} color="primary" variant="outlined" onClick={() => update({ myName: name })} sx={chip} />
              ))}
            </Stack>
          )}
          {bubbles && edited && (
            <Alert severity="info" sx={{ mb: 1.5 }}>
              {t('view.edited')}
            </Alert>
          )}
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={bubbles ? 'chat' : 'text'} {...fade}>
              {bubbles ? (
                <ChatView chat={chat} />
              ) : (
                <InputBase
                  readOnly={showOriginal}
                  multiline
                  fullWidth
                  minRows={8}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  slotProps={{ input: { dir: 'auto', 'aria-label': t('result.title'), spellCheck: false } }}
                  sx={{ fontSize: 16, lineHeight: 1.6, '& textarea': { textAlign: 'start' } }}
                />
              )}
            </motion.div>
          </AnimatePresence>
          <Typography color="textSecondary" sx={{ fontSize: 14, mt: 1.5 }}>
            {t(pasted ? 'result.statsText' : 'result.stats', {
              chars: n.format(chars),
              words: n.format(text.trim() ? text.trim().split(/\s+/).length : 0),
              confidence: n.format(Math.round(confidence)),
            })}
            {' · '}
            <bdi>{t('result.tokens', { tokens: n.format(shownTokens) })}</bdi>
            {!pasted && (
              <>
                {' · '}
                <bdi>{t('result.saved', { saved: n.format(savedPercent(tokens, pages)) })}</bdi>
              </>
            )}
          </Typography>
        </>
      )}
    </Paper>
  )
}
