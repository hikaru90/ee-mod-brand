import { brandSiteBox, brandSiteButton, brandSiteColor, type SiteBoxKind, type SiteButtonKind, type SiteColorKind } from '../../decision-kinds'
import type { GuideDecide, Pick } from '../../guide/review'
import { distance, lch } from './colour'
import type { MeasuredBox, MeasuredButton, MeasuredColor, SiteMeasure } from './types'

/**
 * The decision model's part of reading a website: which job each colour, button and box has. It picks from a
 * closed set about measured facts; it never makes a value up, and every value kept is one the page paints.
 */

export type SiteRoles = {
  /** Colours that stay apart to the eye, biggest area first; `same` are the shades folded into them. */
  colors: { hex: string; same: string[]; kind: SiteColorKind | 'background' }[]
  main: string
  accent: string | null
  box: string | null
  support: string[]
  mainButton: MeasuredButton | null
  secondButton: MeasuredButton | null
  tile: MeasuredBox | null
  notice: MeasuredBox | null
  highlight: MeasuredBox | null
}

const MAX_COLORS = 12
const MAX_BOXES = 14
/** Two shades nobody tells apart on a page (CIEDE2000). The page's own background is never folded away. */
const SAME_SHADE = 4.5

/** The site's colours outside product pictures, near-identical shades folded into the one used most. */
export function distinctColors(m: SiteMeasure): { hex: string; same: string[]; from: MeasuredColor }[] {
  const seen = m.colors.filter((c) => c.places > 0).map((c) => ({ ...c, weight: c.area + c.letters * 40 }))
  const total = seen.reduce((sum, c) => sum + c.weight, 0)
  const out: { hex: string; same: string[]; from: MeasuredColor }[] = []
  for (const c of seen.sort((a, b) => Number(b.hex === m.background) - Number(a.hex === m.background) || b.weight - a.weight)) {
    const near = out.filter((o) => o.hex !== m.background).map((o) => ({ o, d: distance(o.hex, c.hex) })).sort((a, b) => a.d - b.d)[0]
    if (near && near.d < SAME_SHADE) near.o.same.push(c.hex)
    // Under a thousandth of what is painted, a colour is a detail (a status dot), not part of the look.
    else if (c.hex === m.background || c.weight > total * 0.001) out.push({ hex: c.hex, same: [], from: c })
  }
  return out.slice(0, MAX_COLORS)
}

const px = (n: number) => `${Math.round(n)} px`
const describeColor = (c: { hex: string; from: MeasuredColor }, m: SiteMeasure) => {
  const { l, c: chroma } = lch(c.hex)
  const buttons = m.buttons.filter((b) => b.fill === c.hex).reduce((n, b) => n + b.places, 0)
  const boxes = m.boxes.filter((b) => b.fill === c.hex || b.otherFills.includes(c.hex)).reduce((n, b) => n + b.places, 0)
  return `${c.hex} (${chroma < 0.03 ? 'neutral' : 'colourful'}, ${l > 0.85 ? 'light' : l < 0.35 ? 'dark' : 'medium'}): fills ${Math.round(c.from.area / 1000)} thousand px² in ${c.from.places} places, ${c.from.letters} letters set in it, ${buttons} buttons, ${boxes} boxes. Seen with: ${c.from.samples.join(' / ') || '–'}`
}
const describeButton = (b: MeasuredButton) =>
  `${b.fill ? `filled ${b.fill}` : 'no fill'}, text ${b.text}${b.line ? `, outline ${b.line}` : ''}, ${b.places} places, up to ${px(b.height)} high, e.g. “${b.words}”`
const describeBox = (b: MeasuredBox) =>
  `${px(b.width)} × ${px(b.height)}, ${b.gradient ? 'a colour gradient' : `filled ${b.fill}`}${b.otherFills.length ? ` (others of its kind: ${b.otherFills.join(', ')})` : ''}, corners ${px(b.radius)}, ${b.places} on the page${b.repeated ? ' side by side' : ''}${b.nested ? ', lies inside another box' : ''}, ${b.links} links, ${b.fields} form fields. Its words: “${b.words}”`

const best = <T, C extends string>(items: T[], picks: Pick[], kind: C, not: (item: T) => boolean = () => false): T | null =>
  items
    .map((item, i) => ({ item, pick: picks[i]! }))
    .filter((x) => x.pick.choice === kind && !not(x.item))
    .sort((a, b) => (b.pick.distribution[kind] ?? 0) - (a.pick.distribution[kind] ?? 0))[0]?.item ?? null

export async function decideRoles(decide: GuideDecide, m: SiteMeasure, userId: string): Promise<SiteRoles> {
  const distinct = distinctColors(m)
  const open = distinct.filter((c) => c.hex !== m.background)
  const boxes = m.boxes.filter((b) => b.snippet || b.plain).slice(0, MAX_BOXES)
  const buttons = m.buttons.slice(0, 8)
  const intro = `# The website\n${m.title}\nIts background is ${m.background}.`
  const colorState = `${intro}\n\n# Its colours\n${distinct.map((c) => describeColor(c, m)).join('\n')}`
  const buttonState = `${intro}\n\n# Its buttons\n${buttons.map(describeButton).join('\n')}`
  const boxState = `${intro}\n\n# Its boxes\n${boxes.map(describeBox).join('\n')}`

  const ask = <T, C extends string>(kind: Parameters<typeof decide<C>>[0], items: T[], state: string, question: (item: T) => string, id: (item: T) => string) =>
    items.length === 0 ? Promise.resolve<Pick[]>([]) : decide(kind, items.map((item) => ({ state, question: question(item), log: { what: id(item) } })), userId)

  const [colorPicks, buttonPicks, boxPicks] = await Promise.all([
    ask<(typeof open)[number], SiteColorKind>(brandSiteColor, open, colorState, (c) => `# The colour\n${describeColor(c, m)}`, (c) => c.hex),
    ask<MeasuredButton, SiteButtonKind>(brandSiteButton, buttons, buttonState, (b) => `# The button\n${describeButton(b)}`, (b) => b.id),
    ask<MeasuredBox, SiteBoxKind>(brandSiteBox, boxes, boxState, (b) => `# The box\n${describeBox(b)}`, (b) => b.id),
  ])

  const mainButton = best(buttons, buttonPicks, 'main')
  const secondButton = best(buttons, buttonPicks, 'second', (b) => b === mainButton)
  const tile = best(boxes, boxPicks, 'tile', (b) => !b.plain)
  const notice = best(boxes, boxPicks, 'notice', (b) => b === tile || !b.snippet)
  const highlight = best(boxes, boxPicks, 'highlight', (b) => b === tile || b === notice || !b.snippet)

  const folded = (hex: string) => distinct.find((c) => c.hex === hex || c.same.includes(hex))?.hex ?? null
  const likely = (kind: SiteColorKind) => open.map((c, i) => ({ c, p: colorPicks[i]!.distribution[kind] ?? 0 })).sort((a, b) => b.p - a.p)[0]?.c.hex ?? null
  // The button people are meant to press carries the main colour; a page without one says it by its colours.
  const main = (mainButton?.fill && folded(mainButton.fill)) || best(open, colorPicks, 'main')?.hex || likely('main') || (lch(m.background).l > 0.5 ? '#000000' : '#ffffff')
  const box = (tile && !tile.gradient && folded(tile.fill) !== m.background ? folded(tile.fill) : null) ?? best(open, colorPicks, 'box', (c) => c.hex === main)?.hex ?? null
  const accent = best(open, colorPicks, 'accent', (c) => c.hex === main || c.hex === box)?.hex ?? null
  const support = open.filter((c, i) => ['accent', 'support', 'main'].includes(colorPicks[i]!.choice) && ![main, box, accent].includes(c.hex)).map((c) => c.hex)
  return {
    colors: distinct.map((c) => ({ hex: c.hex, same: c.same, kind: c.hex === m.background ? 'background' : (colorPicks[open.indexOf(c)]!.choice as SiteColorKind) })),
    main,
    accent,
    box,
    support: support.slice(0, 3),
    mainButton,
    secondButton,
    tile,
    notice,
    highlight,
  }
}
