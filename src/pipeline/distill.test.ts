import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { hasDot } from '../ocr/bullets.ts'
import { cleanPage, findSticky, stripTruncation } from './cleanPage.ts'
import { distill, type PageInput } from './index.ts'
import { joinLines, render } from './join.ts'
import { dedupeBlocks } from './merge.ts'
import { findOverlap } from './order.ts'
import { normalize, similarity } from './similarity.ts'
import type { OcrLine, OcrPage } from './types.ts'

const load = (n: string): OcrPage => JSON.parse(readFileSync(`fixtures/ocr/${n}.json`, 'utf8'))
const job = (nums: number[]): PageInput[] =>
  nums.map((n, i) => ({ page: load(`IMG_${n}`), name: `IMG_${n}.png`, lastModified: i }))
const auto = { dedupe: true, manual: false }
const nums = [3537, 3538, 3539, 3540, 3541, 3542, 3543]
const rows = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean)
const body = (s: string) => {
  const all = rows(s)
  return all.slice(all.findIndex((l) => l.startsWith('Who We Are')), all.findIndex((l) => l.startsWith('The responsibilities')) + 1)
}

/** A page of 50px lines in a 1000px wide column. */
const page = (texts: string[], y = 1000): OcrPage => ({
  width: 1000,
  height: 3000,
  lines: texts.map((text, i): OcrLine => {
    const bbox = { x0: 50, x1: 50 + text.length * 15, y0: y + i * 50, y1: y + 30 + i * 50 }
    return { text, bbox, confidence: 90, lineHeight: 30, words: [{ text, bbox, confidence: 90 }] }
  }),
})
const filler = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, i) => String.fromCharCode(97 + from + i).repeat(12) + ' end.')
const input = (p: OcrPage, name = ''): PageInput => ({ page: p, name, lastModified: 0 })

/** The fixtures are private screenshots, so a fresh clone does not have them. */
describe.skipIf(!existsSync('fixtures/expected'))('job fixture', () => {
  const expected = existsSync('fixtures/expected') ? body(readFileSync('fixtures/expected/job.txt', 'utf8')) : []
  const check = (order: number[], strip = false) => {
    const pages = job(order).map((p) => (strip ? { ...p, name: '', lastModified: 0 } : p))
    const r = distill(pages, auto)
    expect(r.order.map((i) => order[i])).toEqual(nums)
    expect(r.gaps.size + r.duplicates.size).toBe(0)
    const actual = body(r.text)
    expect(actual.length, r.text).toBe(expected.length)
    actual.forEach((line, i) => {
      expect(line.startsWith('- ')).toBe(expected[i].startsWith('- '))
      expect(similarity(normalize(line), normalize(expected[i])), line).toBeGreaterThanOrEqual(0.95)
    })
  }
  it('is rebuilt from reverse order', () => check([...nums].reverse()))
  it('is rebuilt from a mixed order', () => check([3540, 3537, 3543, 3538, 3542, 3541, 3539]))
  it('does not need filenames', () => check([...nums].reverse(), true))

  it('has no sticky UI inside the text', () => {
    const { text } = distill(job(nums), auto)
    expect(text.match(/Fullstack Engineer/g)).toHaveLength(1)
    expect(text).not.toContain('הגשת מועמדות (')
    expect(text.match(/Who We Are/g)).toHaveLength(1)
  })

  it('marks a missing screenshot', () => {
    const r = distill(job([3543, 3540, 3537, 3538]), auto)
    expect(r.order).toEqual([2, 3, 1, 0])
    expect(r.gaps).toEqual(new Set([1, 0]))
    expect(r.text.match(/\[…\]/g)).toHaveLength(2)
  })

  it('ignores the same screenshot twice', () => {
    const once = distill(job(nums), auto)
    const twice = distill(job([...nums, 3540, 3537]), auto)
    expect(twice.text).toBe(once.text)
    expect(twice.duplicates).toEqual(new Set([7, 8]))
  })

  it('keeps a manual order', () => {
    const r = distill(job([3538, 3537]), { dedupe: true, manual: true })
    expect(r.order).toEqual([0, 1])
  })
})

describe('cleanPage', () => {
  it('finds sticky lines only at the same height', () => {
    const a = page(['Pinned title', ...filler(0, 3)], 100)
    const b = page(['Pinned title', ...filler(5, 8)], 100)
    const c = page(['Pinned title', ...filler(9, 12)], 400)
    expect([...findSticky([a, b, c])]).toEqual([a.lines[0], b.lines[0]])
  })
  it('drops half-cut lines', () => {
    const p = { ...page(['cut top', 'whole line', 'another line', 'half']), crop: { y0: 1000, y1: 2900 } }
    p.lines[3].lineHeight = 15
    expect(cleanPage(p).map((l) => l.text)).toEqual(['whole line', 'another line'])
  })
  it('strips truncation markers', () => {
    for (const m of ['…עוד', ' … עוד', '…ראו עוד', '…more', '... see more']) expect(stripTruncation(`text${m}`)).toBe('text')
    expect(stripTruncation('and one more')).toBe('and one more')
  })
})

describe('overlap', () => {
  const lines = (from: number, to: number) => cleanPage(page(filler(from, to)))
  it('can be most of the page', () => expect(findOverlap(lines(0, 10), lines(1, 11)).count).toBe(9))
  it('is directional', () => {
    expect(findOverlap(lines(0, 6), lines(4, 10)).count).toBe(2)
    expect(findOverlap(lines(4, 10), lines(0, 6)).count).toBe(0)
  })
  it('skips a misread cut line', () => {
    const a = cleanPage(page([...filler(0, 5), '## garbage']))
    expect(findOverlap(a, lines(3, 8))).toEqual({ count: 2, a: 3, b: 0 })
  })
  it('ignores a short shared line', () => {
    expect(findOverlap(cleanPage(page([...filler(0, 3), 'Thanks'])), cleanPage(page(['Thanks', ...filler(5, 8)]))).count).toBe(0)
  })
  it('drops a page that a longer one contains', () => {
    const r = distill([input(page(filler(2, 5), 1300)), input(page(filler(0, 8)))], auto)
    expect(r.duplicates).toEqual(new Set([0]))
    expect(rows(r.text)).toEqual(filler(0, 8))
  })
})

describe('join', () => {
  const join = (...texts: string[]) => render(joinLines(cleanPage(page(texts))))
  const pad = (end: string) => 'word '.repeat(11) + end
  it('joins wrapped lines with a space', () => expect(join(pad('end'), 'next.')).toBe(`${pad('end')} next.`))
  it('joins hyphens and slashes without a space', () => {
    expect(join(pad('large-'), 'scale')).toBe(`${pad('large-')}scale`)
    expect(join(pad('Java/'), 'Type')).toBe(`${pad('Java/')}Type`)
  })
  it('keeps intentional line breaks', () => expect(join('Short.', pad('end'))).toBe(`Short.\n${pad('end')}`))
  it('starts a new item at each bullet', () => {
    expect(join(`• ${pad('a')}`, `- ${pad('b')}`, '▪ c')).toBe(`- ${pad('a')}\n- ${pad('b')}\n- c`)
  })
  it('strips unreadable emoji, but not numbers', () => {
    expect(join('₪ Salary', '4+ years')).toBe('Salary\n4+ years')
  })
  it('puts one blank line at a vertical gap', () => {
    const p = page(['one', 'two', 'three', 'four'])
    for (const l of p.lines.slice(2)) l.bbox = { ...l.bbox, y0: l.bbox.y0 + 400, y1: l.bbox.y1 + 400 }
    expect(render(joinLines(cleanPage(p)))).toBe('one\ntwo\n\nthree\nfour')
  })
})

describe('global dedupe', () => {
  const run = (...texts: string[]) => dedupeBlocks(texts.map((text) => ({ text, breakBefore: true }))).map((b) => b.text)
  const long = 'an invented sentence that is long enough here'
  it('keeps a repeated paragraph once', () => expect(run(long, 'x', `${long}.`)).toEqual([long, 'x']))
  it('replaces a truncated preview by the full text', () => {
    expect(run(long, 'x', `${long} and goes on`)).toEqual([`${long} and goes on`, 'x'])
  })
  it('leaves short repeats alone', () => expect(run('Thanks!', 'Thanks!')).toEqual(['Thanks!', 'Thanks!']))
})

describe('hasDot', () => {
  const draw = (ink: (x: number, y: number) => boolean) => {
    const data = new Uint8ClampedArray(100 * 40 * 4).fill(255)
    for (let y = 0; y < 40; y++) for (let x = 0; x < 100; x++) if (ink(x, y)) data[(y * 100 + x) * 4] = 0
    return hasDot(data, { x: 0, y: 0, width: 100, height: 40 }, 30)
  }
  it('accepts only one small centered dot', () => {
    expect(draw((x, y) => Math.hypot(x - 40, y - 20) < 5)).toBe(true)
    expect(draw(() => false)).toBe(false)
    expect(draw((x, y) => Math.hypot(x - 40, y - 20) < 15)).toBe(false)
    expect(draw((x, y) => Math.hypot(x - 40, y - 20) < 5 || Math.hypot(x - 80, y - 20) < 5)).toBe(false)
  })
})

