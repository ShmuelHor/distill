import createCache from '@emotion/cache'
import { createTheme } from '@mui/material/styles'
import rtlPlugin from '@mui/stylis-plugin-rtl'
import { prefixer } from 'stylis'
import { tokens as t } from './tokens'

export const makeCache = (direction: 'rtl' | 'ltr') =>
  direction === 'rtl'
    ? createCache({ key: 'muirtl', stylisPlugins: [prefixer, rtlPlugin] })
    : createCache({ key: 'mui', stylisPlugins: [prefixer] })

export const makeTheme = (direction: 'rtl' | 'ltr') =>
  createTheme({
    direction,
    palette: {
      mode: 'dark',
      background: { default: t.bg, paper: t.paper },
      text: { primary: t.text, secondary: t.textDim },
      primary: { main: '#9B86FF', contrastText: '#0B0D12' },
      secondary: { main: t.teal },
      success: { main: t.success },
      error: { main: t.error },
      divider: t.border,
    },
    shape: { borderRadius: 12 },
    typography: {
      fontFamily: 'Rubik, system-ui, sans-serif',
      fontSize: 16,
      htmlFontSize: 16,
      body1: { fontSize: 16, lineHeight: 1.6 },
      button: { textTransform: 'none', fontWeight: 500, fontSize: 16 },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          'html, body, #root': { minHeight: '100dvh' },
          body: { minHeight: '100dvh', WebkitTapHighlightColor: 'transparent', overscrollBehaviorY: 'none' },
          'button, a, label, input': { touchAction: 'manipulation' },
          '::selection': { background: 'rgba(124,92,255,.45)' },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: {
            borderRadius: 16,
            border: `1px solid ${t.border}`,
            backgroundImage: 'none',
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
          },
        },
      },
      MuiButton: { styleOverrides: { root: { minHeight: 48, borderRadius: 12 } } },
      MuiIconButton: { styleOverrides: { root: { minWidth: 44, minHeight: 44 } } },
      MuiButtonBase: {
        styleOverrides: {
          root: {
            transition: 'transform .15s, filter .15s',
            '&:active': { transform: 'scale(.97)', filter: 'brightness(1.15)' },
            '&.Mui-focusVisible': { outline: `2px solid ${t.teal}`, outlineOffset: 2 },
            '@media (prefers-reduced-motion: reduce)': { '&:active': { transform: 'none' } },
          },
        },
      },
      MuiSnackbarContent: { styleOverrides: { root: { background: '#232733', color: t.text, border: `1px solid ${t.border}` } } },
      MuiTooltip: { styleOverrides: { tooltip: { fontSize: 13 } } },
    },
  })
