import ContentCopy from '@mui/icons-material/ContentCopy'
import GraphicEq from '@mui/icons-material/GraphicEq'
import ImageOutlined from '@mui/icons-material/ImageOutlined'
import LinkIcon from '@mui/icons-material/Link'
import DoNotDisturbAlt from '@mui/icons-material/DoNotDisturbAlt'
import { Box, Chip, IconButton, Link, Menu, MenuItem, Typography } from '@mui/material'
import { motion, useReducedMotion } from 'motion/react'
import { useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { copyText } from '../hooks/copy'
import { readableLine, shortNames, type Attachment, type Chat, type ChatItem, type ChatLine, type Profile } from '../pipeline/formats/chatView'
import { linkify } from '../pipeline/links'
import { useScan } from '../store/scan'
import { tokens } from '../theme/tokens'

type Message = Extract<ChatItem, { kind: 'message' }>

const LONG_PRESS_MS = 450
const MOVE_PX = 10

const initials = (name: string) => name.split(/\s+/).slice(0, 2).map((w) => [...w][0]).join('')

function ProfileCard({ profile: p }: { profile: Profile }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, p: 1.5, mb: 1, borderRadius: '16px', background: tokens.paper, border: `1px solid ${tokens.border}` }}>
      <Box sx={{ p: '2px', borderRadius: '50%', background: tokens.gradient, flexShrink: 0 }}>
        <Box aria-hidden sx={{ width: 44, height: 44, borderRadius: '50%', background: tokens.bg, display: 'grid', placeItems: 'center', fontWeight: 700 }}>
          {initials(p.name)}
        </Box>
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          <Typography component="h3" dir="auto" sx={{ fontWeight: 700 }}>{p.name}</Typography>
          <Chip size="small" variant="outlined" label={p.degree} />
        </Box>
        {p.headline && (
          <Typography sx={{ fontSize: 14, lineHeight: 1.4, color: 'text.secondary' }}><bdi>{p.headline}</bdi></Typography>
        )}
      </Box>
    </Box>
  )
}

function Divider({ dashed, children }: { dashed?: boolean; children: ReactNode }) {
  const line = { flex: 1, borderTop: `1px ${dashed ? 'dashed #F59E0B' : `solid ${tokens.border}`}` }
  return (
    <Box role="separator" sx={{ display: 'flex', alignItems: 'center', gap: 1.5, my: 1.5 }}>
      <Box sx={line} />
      <Box component="span" dir="auto" sx={{ px: 1.5, py: 0.25, borderRadius: 999, fontSize: 13, color: dashed ? '#F59E0B' : tokens.textDim, background: tokens.paper }}>
        {children}
      </Box>
      <Box sx={line} />
    </Box>
  )
}

function Text({ text }: { text: string }) {
  return linkify(text).map((p, i) =>
    p.href ? (
      <Link key={i} href={p.href} target={p.href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer" color="inherit" sx={{ textDecorationColor: 'currentcolor' }}>
        <bdi>{p.text}</bdi>
      </Link>
    ) : (
      p.text
    ),
  )
}

const ICONS = { image: ImageOutlined, voice: GraphicEq, link: LinkIcon, deleted: DoNotDisturbAlt }

function AttachmentChip({ attachment: a }: { attachment: Attachment }) {
  const { t } = useTranslation()
  const box = { display: 'flex', alignItems: 'center', gap: 1, my: 0.5, p: 1, borderRadius: '12px', background: 'rgba(0,0,0,.22)' }
  if (a.type === 'file') {
    return (
      <Box sx={box}>
        <Box aria-hidden sx={{ width: 40, height: 40, borderRadius: '10px', flexShrink: 0, display: 'grid', placeItems: 'center', background: 'rgba(255,255,255,.14)', fontSize: 11, fontWeight: 700 }}>
          {(a.name?.split('.').pop() ?? '').toUpperCase()}
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Box dir="ltr" sx={{ overflowWrap: 'anywhere', lineHeight: 1.3 }}>{a.name}</Box>
          {a.size && <Box dir="auto" sx={{ fontSize: 13, opacity: 0.85 }}>{a.size}</Box>}
        </Box>
      </Box>
    )
  }
  const Icon = ICONS[a.type]
  return (
    <Box sx={{ ...box, py: 0.5, fontSize: 14, width: 'fit-content', maxWidth: '100%' }}>
      <Icon sx={{ fontSize: 18 }} />
      <Box dir="auto" sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
        {a.type === 'link' ? (
          <>
            {a.name} · <Text text={`https://${a.domain}`} />
          </>
        ) : (
          t(`chat.${a.type}`)
        )}
      </Box>
    </Box>
  )
}

function Lines({ lines }: { lines: ChatLine[] }) {
  // Text lines of a run share one block, so dir="auto" looks at the whole text.
  const runs: ChatLine[][] = []
  for (const l of lines) {
    const last = runs.at(-1)
    if (last && !l.attachment && !last[0].attachment) last.push(l)
    else runs.push([l])
  }
  return runs.map((r, i) =>
    r[0].attachment ? (
      <AttachmentChip key={i} attachment={r[0].attachment} />
    ) : (
      <Box key={i} dir="auto" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', textAlign: 'start' }}>
        <Text text={r.map((l) => l.text).join('\n')} />
      </Box>
    ),
  )
}

function Bubble({ message: m, name, first, last, delay }: { message: Message; name: string; first: boolean; last: boolean; delay: number }) {
  const { t } = useTranslation()
  const showToast = useScan((s) => s.showToast)
  const reduced = useReducedMotion()
  const [menu, setMenu] = useState<HTMLElement | null>(null)
  const [copied, setCopied] = useState(false)
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number }>(undefined)
  const held = useRef(false)

  const cancel = () => clearTimeout(press.current?.timer)
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    held.current = false
    if (e.pointerType === 'mouse') return
    const el = e.currentTarget
    const timer = setTimeout(() => {
      held.current = true
      // The click of the release lands on the menu's backdrop, and must not close it.
      addEventListener('pointerup', () => setTimeout(() => (held.current = false), 350), { once: true })
      setMenu(el)
    }, LONG_PRESS_MS)
    press.current = { timer, x: e.clientX, y: e.clientY }
  }
  const onMove = (e: PointerEvent) => {
    const p = press.current
    if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > MOVE_PX) cancel()
  }
  const copy = () => {
    const labels = { image: t('chat.image'), voice: t('chat.voice'), deleted: t('chat.deleted') }
    void copyText(m.lines.map((l) => readableLine(l, labels)).join('\n')).then((ok) => {
      if (!ok) return showToast('error.copyFailed')
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }
  const label = t(copied ? 'actions.copied' : 'chat.copyMessage')

  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, delay }}
      style={{ display: 'flex', flexDirection: 'column', alignItems: m.me ? 'flex-end' : 'flex-start', marginTop: first ? 12 : 4 }}
    >
      {first && !m.me && (
        <Typography dir="auto" sx={{ fontSize: 13, px: 1, mb: 0.25, color: 'text.secondary' }}>
          {name}
        </Typography>
      )}
      <Box
        sx={{
          display: 'flex',
          flexDirection: m.me ? 'row-reverse' : 'row',
          alignItems: 'center',
          width: '100%',
          '& .copy': { opacity: 0, transition: 'opacity .15s' },
          '&:hover .copy, & .copy:focus-visible': { opacity: 1 },
          '@media (hover: none)': { '& .copy': { position: 'absolute', pointerEvents: 'none' } },
        }}
      >
        <Box
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={cancel}
          onPointerCancel={cancel}
          onContextMenu={(e) => held.current && e.preventDefault()}
          onClickCapture={(e) => {
            // The end of a long press must not open the link under the finger.
            if (held.current) e.preventDefault()
          }}
          sx={{
            maxWidth: '80%',
            minWidth: 0,
            padding: '10px 14px',
            fontSize: 16,
            lineHeight: 1.5,
            borderRadius: '18px',
            '@media (hover: none)': { userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' },
            ...(m.me
              ? { background: tokens.bubble, color: '#fff', ...(last && { borderEndEndRadius: '6px' }) }
              : {
                  background: tokens.paper,
                  border: `1px solid ${tokens.border}`,
                  backdropFilter: 'blur(16px)',
                  WebkitBackdropFilter: 'blur(16px)',
                  ...(last && { borderEndStartRadius: '6px' }),
                }),
          }}
        >
          <Lines lines={m.lines} />
        </Box>
        <IconButton className="copy" onClick={copy} aria-label={label} title={label} color={copied ? 'success' : 'default'}>
          <ContentCopy sx={{ fontSize: 18 }} />
        </IconButton>
      </Box>
      <Menu anchorEl={menu} open={menu !== null} onClose={() => !held.current && setMenu(null)}>
        <MenuItem
          onClick={() => {
            copy()
            setMenu(null)
          }}
          sx={{ gap: 1.5, minHeight: 44 }}
        >
          <ContentCopy sx={{ fontSize: 18 }} />
          {t('chat.copyMessage')}
        </MenuItem>
      </Menu>
    </motion.div>
  )
}

export function ChatView({ chat }: { chat: Chat }) {
  const { t } = useTranslation()
  const names = shortNames(chat.items)
  const same = (a: ChatItem | undefined, b: ChatItem) =>
    a?.kind === 'message' && b.kind === 'message' && a.me === b.me && a.sender === b.sender
  return (
    <Box>
      {chat.profile && <ProfileCard profile={chat.profile} />}
      {chat.items.map((item, i) => {
        if (item.kind === 'date') return <Divider key={i}>{item.text}</Divider>
        if (item.kind === 'gap') return <Divider key={i} dashed>{t('chat.gap')}</Divider>
        return (
          <Bubble
            key={i}
            message={item}
            name={names.get(item.sender) ?? item.sender}
            first={!same(chat.items[i - 1], item)}
            last={!same(chat.items[i + 1], item)}
            delay={Math.min(i * 0.025, 0.5)}
          />
        )
      })}
    </Box>
  )
}
