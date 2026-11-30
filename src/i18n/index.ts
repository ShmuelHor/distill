import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from '../../locales/en.json'
import he from '../../locales/he.json'

const KEY = 'lang'
export type Lang = 'he' | 'en'

function initial(): Lang {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved === 'he' || saved === 'en') return saved
  } catch {
    // Storage is blocked; the browser's language decides.
  }
  return navigator.language.startsWith('he') ? 'he' : 'en'
}

const apply = (lang: string) => {
  document.documentElement.lang = lang
  document.documentElement.dir = i18n.dir(lang)
  document.title = i18n.t('app.title')
}

i18n.on('languageChanged', apply)
void i18n.use(initReactI18next).init({
  lng: initial(),
  fallbackLng: 'he',
  initAsync: false,
  resources: { he: { translation: he }, en: { translation: en } },
  interpolation: { escapeValue: false },
})

export function setLang(lang: Lang) {
  try {
    localStorage.setItem(KEY, lang)
  } catch {
    // It still changes for this visit.
  }
  void i18n.changeLanguage(lang)
}

export default i18n
