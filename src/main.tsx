import '@fontsource/rubik/hebrew-400.css'
import '@fontsource/rubik/hebrew-500.css'
import '@fontsource/rubik/hebrew-700.css'
import '@fontsource/rubik/latin-400.css'
import '@fontsource/rubik/latin-500.css'
import '@fontsource/rubik/latin-700.css'
import './theme/effects.css'
import i18n from './i18n'
import { CacheProvider } from '@emotion/react'
import CssBaseline from '@mui/material/CssBaseline'
import { ThemeProvider } from '@mui/material/styles'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { useTranslation } from 'react-i18next'
import { App } from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import { makeCache, makeTheme } from './theme/theme'

const themes = {
  rtl: { cache: makeCache('rtl'), theme: makeTheme('rtl') },
  ltr: { cache: makeCache('ltr'), theme: makeTheme('ltr') },
}

function Root() {
  useTranslation() // renders again when the language changes
  const { cache, theme } = themes[i18n.dir()]
  return (
    <CacheProvider value={cache}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </ThemeProvider>
    </CacheProvider>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)
