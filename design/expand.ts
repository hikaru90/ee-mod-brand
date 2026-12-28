import { DesignError, type Design, type DesignChannel, type DesignLayout, type DesignPart } from './types'
import { said } from '../said'

/**
 * Turns a layout or free HTML into the finished markup: `{{slot}}` is the text of a slot (escaped, a line
 * break stays one), `{{> part}}` a part of the design system, `{{> part slot=other}}` a part whose slot takes
 * the text of the layout's slot, `{{> part slot="words"}}` one with fixed words. Every part's root is marked
 * `data-ds="<part>"`, so the check knows which part it looks at. Structure only; unknown names fail loud.
 */

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
export const escapeText = (s: string) => s.replace(/[&<>"']/g, (c) => ESCAPES[c]!).replace(/\r?\n/g, '<br>')

const TAG = /\{\{\s*(>)?\s*([a-z][a-z0-9-]*)((?:\s+[a-z][a-z0-9-]*=(?:"[^"]*"|[a-z][a-z0-9-]*))*)\s*\}\}/g
const ARG = /([a-z][a-z0-9-]*)=(?:"([^"]*)"|([a-z][a-z0-9-]*))/g
const MAX_DEPTH = 5

export type SlotValues = Record<string, string>

export function partOf(design: Design, channel: DesignChannel, id: string): DesignPart {
  const part = design.parts.find((p) => p.id === id && p.channel === channel)
  if (!part) throw new DesignError('invalid', said('brand_ds_no_part', { id, known: design.parts.filter((p) => p.channel === channel).map((p) => p.id).join(', ') || '–' }))
  return part
}

export function layoutOf(design: Design, channel: DesignChannel, id: string): DesignLayout {
  const layout = design.layouts.find((l) => l.id === id && l.channel === channel)
  if (!layout) throw new DesignError('not_found', said('brand_ds_no_layout', { id, known: design.layouts.filter((l) => l.channel === channel).map((l) => l.id).join(', ') || '–' }))
  return layout
}

/** A part's root element carries which part it is. */
const marked = (html: string, id: string) => html.replace(/<([a-z][a-z0-9]*)(?=[\s>/])/i, (tag) => `${tag} data-ds="${id}"`)

function expand(design: Design, channel: DesignChannel, html: string, values: SlotValues, depth: number): string {
  if (depth > MAX_DEPTH) throw new DesignError('invalid', said('brand_ds_part_loop'))
  return html.replace(TAG, (_all, isPart: string | undefined, id: string, args: string) => {
    if (!isPart) {
      const value = values[id]
      if (value === undefined) throw new DesignError('invalid', said('brand_ds_no_slot', { id }))
      return escapeText(value)
    }
    const part = partOf(design, channel, id)
    const own: SlotValues = {}
    for (const slot of part.slots) own[slot.id] = values[slot.id] ?? slot.sample
    for (const [, slot, words, from] of args.matchAll(ARG)) {
      if (!part.slots.some((s) => s.id === slot)) throw new DesignError('invalid', said('brand_ds_no_part_slot', { part: id, slot: slot! }))
      if (words !== undefined) own[slot!] = words
      else if (values[from!] !== undefined) own[slot!] = values[from!]!
      else throw new DesignError('invalid', said('brand_ds_no_slot', { id: from! }))
    }
    return marked(expand(design, channel, part.html, own, depth + 1), id)
  })
}

export const expandHtml = (design: Design, channel: DesignChannel, html: string, values: SlotValues = {}) => expand(design, channel, html, values, 0)

export const samplesOf = (item: { slots: { id: string; sample: string }[] }): SlotValues => Object.fromEntries(item.slots.map((s) => [s.id, s.sample]))

/** A layout with these texts; a slot left out stays empty, one the layout doesn't have fails loud. */
export function layoutHtml(design: Design, channel: DesignChannel, layoutId: string, slots: SlotValues): string {
  const layout = layoutOf(design, channel, layoutId)
  const stray = Object.keys(slots).filter((id) => !layout.slots.some((s) => s.id === id))
  if (stray.length) throw new DesignError('invalid', said('brand_ds_stray_slots', { layout: layout.id, slots: stray.join(', '), known: layout.slots.map((s) => s.id).join(', ') || '–' }))
  return expandHtml(design, channel, layout.html, Object.fromEntries(layout.slots.map((s) => [s.id, slots[s.id] ?? ''])))
}

/** A part on its own, with its sample texts. */
export const partHtml = (design: Design, part: DesignPart) => marked(expandHtml(design, part.channel, part.html, samplesOf(part)), part.id)

/** An email part as the email studio keeps it: finished section HTML with the part's sample words, no mark of ours in it. */
const unmarked = (html: string) => html.replace(/ data-ds="[a-z0-9-]+"/g, '')
export const emailSection = (design: Design, part: DesignPart) => unmarked(expandHtml(design, 'email', part.html, samplesOf(part)))

/** The sections an email layout starts a new email with, top to bottom. It is made of email parts and nothing else. */
export function emailStart(design: Design, layout: DesignLayout): { part: string; name: string; html: string }[] {
  const values = samplesOf(layout)
  const out: { part: string; name: string; html: string }[] = []
  const rest = layout.html.replace(TAG, (tag, isPart: string | undefined, id: string) => {
    if (!isPart) return tag
    out.push({ part: id, name: partOf(design, 'email', id).name, html: unmarked(expandHtml(design, 'email', tag, values)) })
    return ''
  })
  if (rest.trim() !== '' || out.length === 0) throw new DesignError('invalid', said('brand_ds_email_parts_only', { layout: layout.name }))
  return out
}

/** Everything in the design system can be put together (each part and layout with its samples); throws the first problem. */
export function assertDrawable(design: Design): void {
  for (const part of design.parts) partHtml(design, part)
  for (const layout of design.layouts) {
    layoutHtml(design, layout.channel, layout.id, samplesOf(layout))
    if (layout.channel === 'email') emailStart(design, layout)
  }
  for (const rule of design.rules) if (rule.example) expandHtml(design, 'canvas', rule.example)
  for (const color of design.colors)
    for (const id of color.only ?? []) if (!design.parts.some((p) => p.id === id)) throw new DesignError('invalid', said('brand_ds_color_only_unknown', { color: color.name, id }))
}
