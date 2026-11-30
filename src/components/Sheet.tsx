import { Box, SwipeableDrawer, Typography, useMediaQuery } from '@mui/material'
import type { ReactNode } from 'react'
import { tokens } from '../theme/tokens'

/** A bottom sheet on phones, a side drawer on desktop. */
export function Sheet({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: ReactNode }) {
  const desktop = useMediaQuery('(min-width: 900px)')
  return (
    <SwipeableDrawer
      anchor={desktop ? 'right' : 'bottom'}
      open={open}
      onOpen={() => {}}
      onClose={onClose}
      disableSwipeToOpen
      slotProps={{
        backdrop: { sx: { backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)' } },
        paper: {
          role: 'dialog',
          'aria-label': title,
          sx: {
            background: 'rgba(20,23,31,.97)',
            borderRadius: desktop ? 0 : '20px 20px 0 0',
            width: desktop ? 380 : undefined,
            maxHeight: desktop ? undefined : '88dvh',
            px: 2.5,
            pt: desktop ? 3 : 1.25,
            pb: 'calc(24px + env(safe-area-inset-bottom))',
          },
        },
      }}
    >
      {!desktop && <Box sx={{ width: 40, height: 4, flexShrink: 0, borderRadius: 2, background: tokens.textDim, mx: 'auto', mb: 2 }} />}
      <Typography component="h2" sx={{ fontSize: 20, fontWeight: 700, mb: 1 }}>
        {title}
      </Typography>
      {children}
    </SwipeableDrawer>
  )
}
