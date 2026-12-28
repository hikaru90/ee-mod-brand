import type { Said } from '../said'
import { said } from '../said'
import type { PieceFacts } from './measure'
import type { Design, DesignRule } from './types'

/**
 * A finished piece held against the design system: what the browser saw (measure.ts) and what the decision
 * model answered about the words. Every finding names the rule in a sentence someone can act on.
 */

export type Finding = { kind: 'problem' | 'note'; rule: string; text: Said }
export type WordAnswer = 'follows' | 'breaks' | 'cannot_tell'

const quoted = (words: string) => (words ? `“${words.length > 40 ? `${words.slice(0, 39)}…` : words}”` : '–')

export function checkLook(design: Design, families: string[], facts: PieceFacts, unit: number): Finding[] {
  const out: Finding[] = []
  const problem = (rule: string, text: Said) => {
    if (!out.some((f) => f.text.key === text.key && JSON.stringify(f.text.params) === JSON.stringify(text.params))) out.push({ kind: 'problem', rule, text })
  }
  const color = (id: string) => design.colors.find((c) => c.id === id)!
  const partName = (id: string) => design.parts.find((p) => p.id === id && p.channel === 'canvas')?.name ?? id

  for (const p of facts.paint) {
    if (p.color === null) {
      problem('colors', p.css.includes('gradient') ? said('brand_ds_check_gradient') : said('brand_ds_check_color_unknown', { color: p.css, where: quoted(p.words) }))
      continue
    }
    const c = color(p.color)
    if (c.only && !(p.part && c.only.includes(p.part))) problem(`color:${c.id}`, said('brand_ds_check_color_only', { color: c.name, parts: c.only.map(partName).join(', '), where: quoted(p.words) }))
  }
  for (const c of design.colors) {
    if (c.max === undefined) continue
    const places = new Set(facts.paint.filter((p) => p.color === c.id).map((p) => p.group)).size
    if (places > c.max) problem(`color:${c.id}`, said('brand_ds_check_color_max', { color: c.name, max: c.max, count: places }))
  }
  const min = design.minCanvasText * unit
  for (const t of facts.text) {
    if (!families.includes(t.family)) problem('type', said('brand_ds_check_font', { font: t.family, fonts: families.join(', '), where: quoted(t.words) }))
    if (t.part === null && t.size < min - 0.5) problem('type', said('brand_ds_check_small', { size: Math.round(t.size / unit), min: design.minCanvasText, where: quoted(t.words) }))
    if (t.outside) problem('fit', said('brand_ds_check_outside', { where: quoted(t.words) }))
  }
  for (const p of design.parts) if (p.required && p.channel === 'canvas' && !facts.parts.includes(p.id)) problem(`part:${p.id}`, said('brand_ds_check_missing_part', { part: p.name }))
  if (facts.refused.length || facts.missingImages) problem('files', said('brand_ds_check_files'))
  if (facts.missingFonts.length) problem('type', said('brand_ds_check_font_missing', { fonts: facts.missingFonts.join(', ') }))
  return out
}

/** The rules about words that hold for this channel. */
export const wordRules = (design: Design) => design.rules.filter((r) => r.about === 'words' && (r.channel === undefined || r.channel === 'canvas'))
/** The rules nobody but the one who looks can check. */
export const lookRules = (design: Design) => design.rules.filter((r) => r.about === 'look' && (r.channel === undefined || r.channel === 'canvas'))

export function checkWords(rules: DesignRule[], answers: WordAnswer[]): Finding[] {
  return rules.flatMap((rule, i): Finding[] => (answers[i] === 'breaks' ? [{ kind: 'problem', rule: rule.id, text: said(rule.kind === 'do' ? 'brand_ds_check_rule_do' : 'brand_ds_check_rule_dont', { rule: rule.text }) }] : []))
}
