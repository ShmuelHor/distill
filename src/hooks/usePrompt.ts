import { useTranslation } from 'react-i18next'
import { useScan } from '../store/scan'
import { useSettings } from '../store/settings'

/** The prompt that is copied before the text, and what it is for. */
export function usePrompt() {
  const { t } = useTranslation()
  const { prompt, detected } = useScan()
  const { promptDefault, prompts } = useSettings()
  const kind = prompt ?? (promptDefault ? detected : 'none')
  return { kind, text: kind === 'none' ? '' : (prompts[kind] ?? t(`prompt.${kind}`)).trim() }
}
