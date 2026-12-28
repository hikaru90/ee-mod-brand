import { describe, expect, it } from 'vitest'
import { checkLook, checkWords, lookRules, wordRules } from './check'
import { testDesign } from './fixture'
import type { PieceFacts } from './measure'

const design = testDesign()
const facts = (over: Partial<PieceFacts> = {}): PieceFacts => ({ paint: [], text: [], parts: ['badge'], refused: [], missingImages: 0, missingFonts: [], words: '', ...over }) as PieceFacts
const paint = (color: string | null, over: Record<string, unknown> = {}) => ({ color, css: '#123456', words: 'Go', part: null, group: 1, ...over })
const rulesOf = (f: PieceFacts) => checkLook(design, ['Inter'], f, 1).map((x) => x.rule)

describe('a finished piece against the design system', () => {
  it('finds nothing in a piece that keeps to it', () => {
    expect(rulesOf(facts({ paint: [paint('ink'), paint('signal')] as never, text: [{ family: 'Inter', part: null, size: 40, outside: false, words: 'Hi' }] as never }))).toEqual([])
  })

  it('names a foreign colour, a colour used too often and one outside its part', () => {
    expect(rulesOf(facts({ paint: [paint(null)] as never }))).toEqual(['colors'])
    expect(rulesOf(facts({ paint: [paint('signal'), paint('signal', { group: 2 })] as never }))).toEqual(['color:signal'])
    expect(rulesOf(facts({ paint: [paint('flag')] as never }))).toEqual(['color:flag'])
    expect(rulesOf(facts({ paint: [paint('flag', { part: 'badge' })] as never }))).toEqual([])
  })

  it('names a foreign typeface, words too small to read and words outside the picture', () => {
    expect(rulesOf(facts({ text: [{ family: 'Arial', part: null, size: 14, outside: true, words: 'small' }] as never }))).toEqual(['type', 'type', 'fit'])
  })

  it('misses a part every piece carries', () => {
    expect(rulesOf(facts({ parts: [] }))).toEqual(['part:badge'])
  })

  it('leaves the words to the decision model and the look to whoever designs', () => {
    expect(wordRules(design).map((r) => r.id)).toEqual(['one'])
    expect(lookRules(design).map((r) => r.id)).toEqual(['bars'])
    expect(checkWords(wordRules(design), ['breaks']).map((f) => f.rule)).toEqual(['one'])
    expect(checkWords(wordRules(design), ['cannot_tell'])).toEqual([])
  })
})
