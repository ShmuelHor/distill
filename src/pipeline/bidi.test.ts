import { describe, expect, it } from 'vitest'
import { isRtlLine, orderWords, stripMarks } from './bidi'
import { fixBullet, fixVav, fixWord } from './fixes'
import type { OcrWord } from './types'

/** Builds a line from words in their on-screen order, left to right. */
function visual(words: string[], x = 300): OcrWord[] {
  return words.map((text) => {
    const bbox = { x0: x, y0: 0, x1: x + text.length * 15, y1: 30 }
    x = bbox.x1 + 15
    return { text, bbox, confidence: 90 }
  })
}
function read(texts: string[], x?: number) {
  const words = visual(texts, x)
  return orderWords(words, isRtlLine(words, 1179)).map((w) => w.text).join(' ')
}

describe('bidi', () => {
  it('rebuilds mixed Hebrew/English lines', () => {
    // On screen a Latin list reads left to right, and its Hebrew prefix sits at its right edge.
    expect(read(['SQL-ו', 'Vue.js,', 'Go,', 'Rust-ב', 'ידע'], 500)).toBe('ידע ב-Vue.js, Go, Rust ו-SQL')
    expect(read(['(Python,', 'Django,', 'Vue,', 'Redis)', 'בפרויקט'], 500)).toBe('בפרויקט (Python, Django, Vue, Redis)')
    expect(read(['8:00-17:00.', 'לקהל,', 'פתוחה', 'החנות'])).toBe('החנות פתוחה לקהל, 8:00-17:00.')
  })

  it('keeps numbers in place in Hebrew lines', () => {
    expect(read(['לדוגמה', 'פריטים', '+', '5', 'דרושים'])).toBe('דרושים 5 + פריטים לדוגמה')
  })

  it('keeps English lines, and LTR lines with a Hebrew word', () => {
    expect(read(['Who', 'We', 'Are:'], 50)).toBe('Who We Are:')
    expect(read(['Working', 'with', 'שלום', 'team'], 50)).toBe('Working with שלום team')
  })

  it('removes direction marks', () => {
    expect(stripMarks('‎React‏')).toBe('React')
  })
})

describe('fixes', () => {
  const w = (text: string) => visual([text])[0]
  it('restores Hebrew prefixes read as Latin glyphs', () => {
    expect(fixWord(w('MySQL-I'), true, 4)).toBe('MySQL-ו')
    expect(fixWord(w('React-1'), true, 22)).toBe('React-ב')
    expect(fixWord(w('LinkedIn-7'), true, 20)).toBe('LinkedIn-ל')
    expect(fixWord(w('Windows-1'), false, 4)).toBe('Windows-1')
  })
  it('moves punctuation after a number in RTL lines', () => {
    expect(fixWord(w('.8:00-17:00'), true)).toBe('8:00-17:00.')
    expect(fixWord(w('.5'), false)).toBe('.5')
  })
  it('fixes AI, short links and bullets', () => {
    expect(fixWord(w('Al-assisted'), false)).toBe('AI-assisted')
    expect(fixWord(w('Also'), false)).toBe('Also')
    expect(fixWord(w('https://Inkd.in/x'), false)).toBe('https://lnkd.in/x')
    expect(fixBullet('+ ניסיון')).toBe('- ניסיון')
  })
})

describe('Latin lists in Hebrew lines', () => {
  const word = (text: string, x0: number, x1: number, height = 29): OcrWord => ({ text, confidence: 90, bbox: { x0, x1, y0: 0, y1: height } })
  const line = (bar: OcrWord) => [
    word('ב31.10.', 121, 274), word('ומתחיל', 290, 478), word('React', 497, 631), bar, word('Vue,', 673, 795), word('Django', 816, 966), word('עם', 984, 1038),
  ]
  const text = (words: OcrWord[]) => orderWords(fixVav(words), true).map((w) => w.text).join(' ')
  it('reads a vav that looks like a bar', () => {
    expect(text(line(word('|', 649, 653)))).toBe('עם Vue, Django ו React ומתחיל ב31.10.')
  })
  it('keeps a real bar, which is taller', () => {
    expect(fixVav(line(word('|', 649, 653, 40))).map((w) => w.text)).toContain('|')
  })
  it('moves the punctuation to the end of the Latin run', () => {
    expect(text([word('הפרק', 550, 668), word('סוף', 687, 733), word('.Redis', 750, 878), word('|', 896, 900), word('React', 920, 1039)])).toBe('React ו Redis. סוף הפרק')
    expect(text([word('ועוד', 100, 190), word(',Acme', 200, 300), word('LTD', 320, 400), word('אצל', 420, 500)])).toBe('אצל Acme LTD, ועוד')
    expect(text([word('.NET', 100, 190), word('ניסיון', 200, 300)])).toBe('ניסיון .NET')
  })
})
