import {
  DndContext, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core'
import { SortableContext, rectSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import Add from '@mui/icons-material/Add'
import ArrowBackIosNew from '@mui/icons-material/ArrowBackIosNew'
import ArrowForwardIos from '@mui/icons-material/ArrowForwardIos'
import CheckCircle from '@mui/icons-material/CheckCircle'
import Close from '@mui/icons-material/Close'
import ImageOutlined from '@mui/icons-material/ImageOutlined'
import Refresh from '@mui/icons-material/Refresh'
import WarningAmber from '@mui/icons-material/WarningAmber'
import { Box, ButtonBase, CircularProgress, IconButton, Stack, Tooltip, Typography } from '@mui/material'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { MAX_FILES, useScan, type Item } from '../store/scan'
import { tokens } from '../theme/tokens'

const W = 76
const H = 116
const badge = { position: 'absolute', bottom: 4, insetInlineStart: 4, display: 'flex', borderRadius: 4, background: 'rgba(11,13,18,.82)' } as const

function Thumb({ item, index }: { item: Item; index: number }) {
  const { t } = useTranslation()
  const selected = useScan((s) => s.selectedId === item.id)
  const progress = useScan((s) => (item.state === 'processing' ? s.progress : null))
  const { select, remove, retry } = useScan.getState()
  const { setNodeRef, listeners, attributes, transform, transition, isDragging } = useSortable({ id: item.id })
  const note = item.duplicate ? t('batch.duplicate') : item.unrelated ? t('batch.unrelated') : item.gap ? t('batch.gap') : item.errorKey ? t(item.errorKey) : ''

  return (
    <Box
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      sx={{ position: 'relative', flex: 'none', zIndex: isDragging ? 2 : 0, opacity: isDragging ? 0.85 : 1 }}
    >
      <Tooltip title={note}>
        <ButtonBase
          {...attributes}
          {...listeners}
          onClick={() => select(item.id)}
          aria-label={`${t('a11y.preview')} ${index + 1}${note && `, ${note}`}`}
          aria-pressed={selected}
          sx={{
            width: W,
            height: H,
            borderRadius: 1.5,
            overflow: 'hidden',
            background: tokens.paper,
            border: `2px solid ${selected ? tokens.violet : item.gap || item.unrelated ? '#F59E0B' : tokens.border}`,
            // A long press must not open the iOS image menu. Panning still scrolls the strip.
            WebkitTouchCallout: 'none',
            userSelect: 'none',
          }}
        >
          {item.thumb ? (
            <Box component="img" src={item.thumb} alt="" draggable={false} sx={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top', pointerEvents: 'none', opacity: item.duplicate ? 0.3 : 1 }} />
          ) : (
            <ImageOutlined sx={{ color: tokens.textDim }} />
          )}
        </ButtonBase>
      </Tooltip>
      {item.state === 'processing' && (
        <CircularProgress
          aria-hidden
          size={36}
          variant={progress?.key === 'recognizing' ? 'determinate' : 'indeterminate'}
          value={progress?.percent ?? 0}
          sx={{ position: 'absolute', top: H / 2 - 18, left: W / 2 - 18, pointerEvents: 'none' }}
        />
      )}
      {item.state === 'done' && !item.duplicate && (
        <Box sx={{ ...badge, pointerEvents: 'none' }}>
          {item.gap || item.unrelated ? <WarningAmber sx={{ fontSize: 18, color: '#F59E0B' }} /> : <CheckCircle sx={{ fontSize: 18, color: tokens.success }} />}
        </Box>
      )}
      {item.duplicate && (
        <Typography aria-hidden sx={{ ...badge, insetInlineEnd: 4, px: 0.5, justifyContent: 'center', fontSize: 11, lineHeight: 1.3, textAlign: 'center', pointerEvents: 'none' }}>
          {t('batch.duplicate')}
        </Typography>
      )}
      {item.state === 'error' && (
        <IconButton onClick={() => retry(item.id)} aria-label={t('actions.retry')} sx={{ position: 'absolute', bottom: 0, insetInlineStart: 0, width: 44, height: 44, color: tokens.error }}>
          <WarningAmber sx={{ fontSize: 18 }} />
          <Refresh sx={{ fontSize: 18 }} />
        </IconButton>
      )}
      <IconButton
        onClick={() => remove(item.id)}
        aria-label={`${t('batch.remove')} ${index + 1}`}
        sx={{ position: 'absolute', top: -6, insetInlineEnd: -6, width: 44, height: 44, alignItems: 'flex-start', justifyContent: 'flex-end' }}
      >
        <Close sx={{ fontSize: 20, p: '2px', borderRadius: '50%', background: 'rgba(11,13,18,.9)', color: tokens.text, border: `1px solid ${tokens.border}` }} />
      </IconButton>
    </Box>
  )
}

/** The images in reading order. */
export function Strip() {
  const { t, i18n } = useTranslation()
  const { items, selectedId, move, add } = useScan()
  const input = useRef<HTMLInputElement>(null)
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    // Enter and Space select; the arrow buttons move.
    useSensor(KeyboardSensor, { keyboardCodes: { start: [], cancel: ['Escape'], end: [] } }),
  )
  const index = items.findIndex((i) => i.id === selectedId)
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over) move(Number(active.id), items.findIndex((i) => i.id === over.id))
  }
  const rtl = i18n.dir() === 'rtl'
  const [Back, Forward] = rtl ? [ArrowForwardIos, ArrowBackIosNew] : [ArrowBackIosNew, ArrowForwardIos]

  return (
    <Box sx={{ mb: 2 }}>
      <Box sx={{ display: 'flex', gap: 1.25, overflowX: 'auto', mx: -2, px: 2, pt: 1, pb: 0.5 }}>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={items.map((i) => i.id)} strategy={rectSortingStrategy}>
            {items.map((item, i) => (
              <Thumb key={item.id} item={item} index={i} />
            ))}
          </SortableContext>
        </DndContext>
        {items.length < MAX_FILES && (
          <ButtonBase
            onClick={() => input.current?.click()}
            aria-label={t('batch.add')}
            sx={{ flex: 'none', width: W, height: H, borderRadius: 1.5, border: `1px dashed ${tokens.textDim}`, color: tokens.textDim }}
          >
            <Add />
          </ButtonBase>
        )}
      </Box>
      {items.length > 1 && index >= 0 && (
        <Stack direction="row" sx={{ justifyContent: 'center', alignItems: 'center', gap: 1 }}>
          <IconButton onClick={() => move(items[index].id, index - 1)} disabled={index === 0} aria-label={t('batch.moveBack')} sx={{ width: 44, height: 44 }}>
            <Back fontSize="small" />
          </IconButton>
          <Typography color="textSecondary" sx={{ fontSize: 14 }}>
            <bdi dir="ltr">{`${index + 1} / ${items.length}`}</bdi>
          </Typography>
          <IconButton onClick={() => move(items[index].id, index + 1)} disabled={index === items.length - 1} aria-label={t('batch.moveForward')} sx={{ width: 44, height: 44 }}>
            <Forward fontSize="small" />
          </IconButton>
        </Stack>
      )}
      <input
        ref={input}
        hidden
        multiple
        type="file"
        accept="image/*"
        onChange={(e) => {
          add([...(e.target.files ?? [])])
          e.target.value = ''
        }}
      />
    </Box>
  )
}
