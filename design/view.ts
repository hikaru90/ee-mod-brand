import { formatHex, parse } from 'culori'
import type { Locale } from 'eigen-sdk/official'
import { saidOf, say } from '../said'
import type { SocialFormatId } from '../social/types'
import { canvasDocument, emailDocument, partDocument, type AssetUrl } from './document'
import { expandHtml, layoutHtml, partHtml, samplesOf, type SlotValues } from './expand'
import type { Design, DesignLayout, DesignPart } from './types'

/**
 * A design system as a page draws it: the same documents the server draws, put together in the browser, so a
 * change shows at once and looks like the finished picture. Client-safe.
 */
export type DesignView = {
  setId: string
  name: string
  /** false: nobody wrote one yet, it follows from the style's colours and fonts. */
  own: boolean
  cssVars: Record<string, string>
  design: Design
  fontCss: string
  /** Every picture's address by name. */
  assets: Record<string, string>
}

const urlOf = (view: DesignView): AssetUrl => (name) => view.assets[name] ?? null
const base = (view: DesignView) => ({ design: view.design, style: { cssVars: view.cssVars }, fontCss: view.fontCss, assets: urlOf(view) })

export const canvasOf = (view: DesignView, html: string, format: SocialFormatId, motion = false) =>
  canvasDocument({ ...base(view), html: expandHtml(view.design, 'canvas', html), format, motion })

export const layoutCanvas = (view: DesignView, layout: DesignLayout, format: SocialFormatId, slots: SlotValues = samplesOf(layout), motion = false) =>
  canvasDocument({ ...base(view), html: layoutHtml(view.design, 'canvas', layout.id, slots), format, motion })

export const partPreview = (view: DesignView, part: DesignPart) =>
  part.channel === 'email' ? emailDocument({ ...base(view), html: partHtml(view.design, part) }) : partDocument({ ...base(view), html: partHtml(view.design, part), motion: false })

/** An icon that only exists inside another part (`notice-icon-1` in `notice`) is no part to show by itself. */
export const partsToShow = (parts: DesignPart[]): DesignPart[] =>
  parts.filter((part) => {
    const inside = /^(.+)-icon-\d+$/.exec(part.id)?.[1]
    return !inside || !parts.some((p) => p.id === inside && p.html.includes(`{{> ${part.id}}}`))
  })

export const layoutEmail = (view: DesignView, layout: DesignLayout) => emailDocument({ ...base(view), html: layoutHtml(view.design, 'email', layout.id, samplesOf(layout)) })

/** What is drawn, or why it can't be, in the reader's language (a part that doesn't exist, a text it has no place for). */
export type Drawn = { html: string; problem: null } | { html: null; problem: string }
export function drawn(make: () => string, locale: Locale): Drawn {
  try {
    return { html: make(), problem: null }
  } catch (err) {
    const said = saidOf(err)
    if (!said) throw err
    return { html: null, problem: say(said, locale) }
  }
}

/** A colour's value as it is painted: `var(--primary)` is the style's own. */
export function colorOf(view: Pick<DesignView, 'cssVars'>, value: string): string {
  const token = /^var\((--[a-z0-9-]+)\)$/.exec(value.trim())?.[1]
  return token ? (view.cssVars[token] ?? value) : value
}

/** A colour as someone would type it (`#ffc800`); null for a gradient, which has no one value. */
export function colorCode(view: Pick<DesignView, 'cssVars'>, value: string): string | null {
  const parsed = parse(colorOf(view, value))
  return parsed ? formatHex(parsed) : null
}

/** A colour as someone reads it: `#ffc800`, `#000000 · 72 %`, a gradient by its first and last colour. */
export function colorLabel(view: Pick<DesignView, 'cssVars'>, value: string): string {
  const painted = colorOf(view, value)
  const one = parse(painted)
  if (one) return `${formatHex(one)}${one.alpha !== undefined && one.alpha < 0.995 ? ` · ${Math.round(one.alpha * 100)} %` : ''}`
  const stops = (painted.match(/(?:rgba?|hsla?|oklch|oklab|lab|lch)\([^()]*\)|#[0-9a-f]{3,8}\b/gi) ?? []).flatMap((c) => parse(c) ?? [])
  const ends = [stops[0], stops.at(-1)].flatMap((c) => (c ? [formatHex(c)] : []))
  return [...new Set(ends)].join(' → ')
}

const FONT_TOKEN = { display: '--font-display', sans: '--font-sans', mono: '--font-mono' } as const
/** The typeface behind a text size, as people know it: `"Inter", sans-serif` → Inter. */
export function fontNameOf(view: Pick<DesignView, 'cssVars'>, font: keyof typeof FONT_TOKEN): string {
  const stack = view.cssVars[FONT_TOKEN[font]] ?? view.cssVars['--font-sans'] ?? ''
  return (stack.split(',')[0] ?? '').trim().replace(/^["']|["']$/g, '')
}

/** Words to show a text size in: the company's own, from its layouts. */
export function wordsFor(design: Design, index: number): string {
  const samples = design.layouts.flatMap((l) => l.slots.map((s) => s.sample)).filter((s) => s.trim() !== '')
  return samples[index % Math.max(samples.length, 1)] ?? design.type[index]?.name ?? ''
}
