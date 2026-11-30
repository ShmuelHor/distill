function legacyCopy(text: string): boolean {
  const el = document.createElement('textarea')
  el.value = text
  el.readOnly = true
  el.style.position = 'fixed'
  el.style.opacity = '0'
  el.style.fontSize = '16px'
  document.body.append(el)
  el.select()
  el.setSelectionRange(0, text.length)
  const ok = document.execCommand('copy')
  el.remove()
  return ok
}

/** Must be called directly in the tap handler, with no await before it (iOS). */
export function copyText(text: string): Promise<boolean> {
  if (!navigator.clipboard?.writeText) return Promise.resolve(legacyCopy(text))
  return navigator.clipboard.writeText(text).then(
    () => true,
    () => legacyCopy(text),
  )
}
