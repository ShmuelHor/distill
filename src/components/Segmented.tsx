import { Box, ButtonBase } from '@mui/material'
import { motion } from 'motion/react'
import { useId, type KeyboardEvent } from 'react'
import { tokens } from '../theme/tokens'

interface Props<T extends string> {
  label: string
  value: T | null
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
}

/** A segmented control. The active indicator slides between the options. */
export function Segmented<T extends string>({ label, value, options, onChange }: Props<T>) {
  const id = useId()
  const active = options.findIndex((o) => o.value === value)
  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl'
    const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1, ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const next = (Math.max(active, 0) + step + options.length) % options.length
    onChange(options[next].value)
    ;(e.currentTarget.children[next] as HTMLElement).focus()
  }
  return (
    <Box role="radiogroup" aria-label={label} onKeyDown={onKey} sx={{ display: 'flex', p: 0.5, mb: 1.5, borderRadius: '14px', border: `1px solid ${tokens.border}`, background: tokens.paper }}>
      {options.map((o, i) => (
        <ButtonBase
          key={o.value}
          role="radio"
          aria-checked={i === active}
          tabIndex={i === Math.max(active, 0) ? 0 : -1}
          onClick={() => onChange(o.value)}
          sx={{ flex: 1, minHeight: 44, borderRadius: '10px', fontFamily: 'inherit', fontSize: 15, fontWeight: 500, position: 'relative', color: i === active ? tokens.text : tokens.textDim }}
        >
          {i === active && (
            <motion.span
              layoutId={id}
              transition={{ type: 'spring', stiffness: 400, damping: 32 }}
              style={{ position: 'absolute', inset: 0, borderRadius: 10, background: 'rgba(124,92,255,.28)', border: '1px solid rgba(124,92,255,.5)' }}
            />
          )}
          <span style={{ position: 'relative' }}>{o.label}</span>
        </ButtonBase>
      ))}
    </Box>
  )
}
