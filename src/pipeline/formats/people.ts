const DEGREE = '(1st|2nd|3rd\\+?|ראשון|שני|שלישי\\+?)'
const NAME_LINE = new RegExp(`^(.*\\p{L}.*?)\\s*[·•.\\-–]\\s*${DEGREE}\\s*[^\\p{L}]*$`, 'iu')
const REVERSED = new RegExp(`^[^\\p{L}]*${DEGREE}\\s*[·•.\\-–]\\s*(.*\\p{L}.*)$`, 'iu')

/** A person's name with the connection degree, in either order. */
export function person(text: string): { name: string; degree: string } | null {
  const m = NAME_LINE.exec(text)
  if (m) return { name: m[1], degree: m[2] }
  const r = REVERSED.exec(text)
  return r && { name: r[2], degree: r[1] }
}

/** Badges, emoji and icons are read as stray characters at the ends of the line. */
export function trimJunk(text: string): string {
  const junk = /^(?:[^\p{L}]{1,3}|\p{L}|in)$/u
  const tokens = text.split(/\s+/)
  while (tokens.length > 1 && junk.test(tokens[0]) && tokens[0] !== '|') tokens.shift()
  while (tokens.length > 1 && junk.test(tokens.at(-1)!) && tokens.at(-1) !== '&') tokens.pop()
  return tokens.join(' ')
}

/** Only the words of the name. Next to a Latin name, one or two Hebrew letters are a misread icon. */
export function cleanName(text: string): string {
  const latin = /[A-Za-z]{3}/.test(text)
  return text
    .split(/\s+/)
    .filter((t) => /^\p{L}[\p{L}.'’"״׳-]*$/u.test(t) && t !== 'in')
    .filter((t) => !(t.length === 1 || (latin && (/^[א-ת]{1,2}$/.test(t) || /^[a-z]{2}$/.test(t)))))
    .join(' ')
}
