import { wcagContrast } from 'culori'
import type { Locale } from 'eigen-sdk/official'
import { baseDesign, PLAIN_TOKENS } from '../../design/base'
import { assertDrawable } from '../../design/expand'
import { COMPANY_LOGO, designSchema, type DesignColor, type DesignInput, type DesignLayout, type DesignPart, type DesignSlot, type DesignType } from '../../design/types'
import { said, say, type SaidParam } from '../../said'
import type { BrandServerKey } from '../../server-messages'
import { distance, lch } from './colour'
import type { SiteRoles } from './decide'
import { siteStyleSchema, type MeasuredBox, type MeasuredButton, type MeasuredText, type SiteMeasure, type SiteStyle, type Snippet } from './types'

/**
 * The design system of a website, put together from what the page paints (measure.ts) and the job each piece
 * has (decide.ts). Nothing is made up here: every colour, typeface, corner and part comes from the page, only
 * scaled to a post. Names come in the language of whoever reads the site.
 */

export type BuildInput = {
  measure: SiteMeasure
  roles: SiteRoles
  companyName: string
  hasLogo: boolean
  /** The name a logo that is no drawing gets as a picture (one per reading, so no style changes another's). */
  logoName: string
  locale: Locale
}

/** Parts and colours a style can't do without. */
export const KEPT = ['background', 'main', 'on-main', 'text', 'logo', 'pill']

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const round = (n: number, d = 2) => Number(n.toFixed(d))
const solid = (hex: string) => hex.slice(0, 7)
const alphaOf = (hex: string) => (hex.length === 9 ? parseInt(hex.slice(7), 16) / 255 : 1)
const withAlpha = (hex: string, a: number) => (a > 0.995 ? hex : `${hex}${Math.round(a * 255).toString(16).padStart(2, '0')}`)
/** What a see-through colour looks like on a ground. */
function flatten(hex: string, ground: string): string {
  const a = alphaOf(hex)
  const at = (h: string, i: number) => parseInt(h.slice(i, i + 2), 16)
  return `#${[1, 3, 5].map((i) => Math.round(at(hex, i) * a + at(ground, i) * (1 - a)).toString(16).padStart(2, '0')).join('')}`
}
/** Black or white, or the two colours the site has for it: whichever reads best on a ground. */
const readable = (ground: string, options: string[]) => [...options].sort((a, b) => wcagContrast(b, ground) - wcagContrast(a, ground))[0]!
const slug = (id: string) => id.replace(/[^a-z0-9-]/g, '')

export function buildSiteStyle(input: BuildInput): SiteStyle {
  const { measure: m, roles, locale } = input
  const t = (key: BrandServerKey, params?: Record<string, SaidParam>) => say(said(key, params), locale)
  const bg = m.background
  const base = baseDesign(input)

  // ── Typefaces ─────────────────────────────────────────────────────────────
  const most = (list: MeasuredText[]) => {
    const sum = new Map<string, number>()
    for (const x of list) sum.set(x.family, (sum.get(x.family) ?? 0) + x.letters)
    return [...sum.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  }
  const biggest = [...m.texts].sort((a, b) => b.size - a.size)[0]
  const headings = m.texts.filter((x) => x.heading > 0)
  const top = [1, 2].map((level) => headings.filter((x) => x.heading === level).sort((a, b) => b.letters - a.letters)[0]).find((x) => x) ?? biggest
  const sans = most(m.texts.filter((x) => x.heading === 0 && !x.mono)) ?? top?.family ?? 'Inter'
  const display = top?.family ?? sans
  const button = roles.mainButton
  const mono = (button?.mono ? button.family : undefined) ?? most(m.texts.filter((x) => x.mono && x.family !== sans && x.family !== display))
  const stack = (family: string, fallback: string) => `"${family.replace(/["\\{};<>]/g, '')}", ${m.texts.find((x) => x.family === family)?.generic ?? fallback}`
  const fontOf = (family: string, isMono = false): DesignType['font'] => (family === mono || (isMono && mono) ? 'mono' : family === display && display !== sans ? 'display' : 'sans')

  // ── Colours ───────────────────────────────────────────────────────────────
  const { main, box, accent } = roles
  const legible = (x: MeasuredText) => wcagContrast(x.color, bg) > 3
  const headColor = headings.filter((x) => legible(x) && x.alpha > 0.95).sort((a, b) => b.letters - a.letters)[0]?.color
  const text = headColor ?? m.texts.filter((x) => legible(x) && x.alpha > 0.95).sort((a, b) => b.letters - a.letters)[0]?.color ?? readable(bg, ['#000000', '#ffffff'])
  const sameText = distance(text, main) < 4.5
  const onMain = button && button.fill && distance(button.fill, main) < 4.5 ? button.text : readable(main, ['#ffffff', '#000000', bg])
  const running = m.texts.filter((x) => x.heading === 0 && !x.mono && legible(x) && x.size >= 14).sort((a, b) => b.letters - a.letters)[0]
  const bodyValue = running ? withAlpha(running.color, running.alpha) : text
  const tones = m.twoTone ? [m.twoTone.first, m.twoTone.second] : []
  const quietValue = tones.find((x) => x !== text && x !== bodyValue && wcagContrast(solid(x), bg) > 3) ?? null

  const colors: DesignColor[] = []
  /** Hex on the page → the design system's colour. */
  const known: { hex: string; id: string }[] = []
  const add = (c: DesignColor, ...hexes: string[]) => {
    colors.push(c)
    for (const hex of hexes) known.push({ hex, id: c.id })
  }
  const shades = (hex: string) => [hex, ...(roles.colors.find((c) => c.hex === hex)?.same ?? [])]
  add({ id: 'background', name: t('brand_ds_base_color_background'), use: t('brand_site_background_use'), value: 'var(--background)' }, bg)
  add({ id: 'main', name: t('brand_ds_base_color_main'), use: t('brand_site_main_use'), value: 'var(--primary)' }, ...shades(main))
  if (onMain !== bg) add({ id: 'on-main', name: t('brand_ds_base_color_on_main'), use: t('brand_ds_base_color_on_main_use'), value: 'var(--primary-foreground)' }, onMain)
  if (!sameText) add({ id: 'text', name: t('brand_ds_base_color_text'), use: t('brand_ds_base_color_text_use'), value: 'var(--foreground)' }, ...shades(text))
  if (box) add({ id: 'box', name: t('brand_site_box'), use: t('brand_site_box_use'), value: 'var(--muted)' }, ...shades(box))
  if (accent) add({ id: 'accent', name: t('brand_ds_base_color_accent'), use: t('brand_site_accent_use'), value: 'var(--accent)' }, ...shades(accent))
  roles.support.filter((hex) => hex !== text).forEach((hex, i) => add({ id: `support-${i + 1}`, name: t('brand_site_support', { n: i + 1 }), use: t('brand_site_support_use'), value: hex }, ...shades(hex)))
  if (bodyValue !== text) add({ id: 'body', name: t('brand_site_body'), use: t('brand_site_body_use'), value: bodyValue }, ...(alphaOf(bodyValue) === 1 ? [bodyValue] : []))
  if (quietValue) add({ id: 'quiet', name: t('brand_site_quiet'), use: t('brand_site_quiet_use'), value: quietValue }, ...(alphaOf(quietValue) === 1 ? [quietValue] : []))
  if (accent) {
    // A pale tint of the accent belongs to it, even when only the site's own pictures show it.
    const from = lch(accent)
    const pale = m.colors.filter((c) => {
      const o = lch(c.hex)
      const turn = Math.abs(o.h - from.h)
      return o.c > 0.02 && from.c > 0.05 && Math.min(turn, 360 - turn) < 25 && o.l > 0.9 && o.l > from.l + 0.04 && o.c < from.c && !known.some((k) => distance(k.hex, c.hex) < 4.5)
    }).sort((a, b) => b.area - a.area || b.places + b.inPictures - (a.places + a.inPictures))[0]
    if (pale) add({ id: 'accent-pale', name: t('brand_site_pale'), use: t('brand_site_pale_use'), value: pale.hex }, pale.hex)
  }
  if (m.line) add({ id: 'line', name: t('brand_site_line'), use: t('brand_site_line_use', { px: round(m.line.width, 1) }), value: m.line.color })

  const textId = sameText ? 'main' : 'text'
  const v = (id: string) => `var(--ds-${id})`
  const ink = v(textId)
  const bodyInk = colors.some((c) => c.id === 'body') ? v('body') : ink
  const nearest = (hex: string, within: number) => known.map((k) => ({ ...k, d: distance(k.hex, hex) })).sort((a, b) => a.d - b.d).find((k) => k.d < within)?.id ?? null
  const hexOfId = (id: string) => known.find((k) => k.id === id)!.hex
  const inkOn = (ground: string) => {
    const hex = readable(ground, [text, bg, onMain])
    return v(nearest(hex, 0.5) ?? textId)
  }

  // ── Parts, rebuilt from the page ──────────────────────────────────────────
  const parts: DesignPart[] = []
  const css: string[] = [
    `.canvas { display: flex; flex-direction: column; gap: calc(56 * var(--u)); padding: calc(88 * var(--u)); background: ${v('background')}; color: ${ink}; }`,
    `.canvas[data-format=story] { padding-block: calc(250 * var(--u)) calc(320 * var(--u)); }`,
    `.canvas[data-format=landscape] { padding: calc(72 * var(--u)); gap: calc(32 * var(--u)); }`,
    `.stage { flex: 1; min-height: 0; display: flex; flex-direction: column; justify-content: center; align-items: flex-start; gap: calc(44 * var(--u)); }`,
    `.canvas .t-headline, .canvas .t-headline-2 { text-wrap: balance; overflow-wrap: break-word; }`,
    `.lead { color: ${bodyInk}; text-wrap: pretty; }`,
  ]
  /** The rules of one part, under its name, so leaving the part out takes them along. */
  const cssOf = (id: string, lines: string[]) => css.push(`/* ${id} */`, ...lines, `/* end ${id} */`)

  const slotsOf = (samples: string[], labels: string[] = []): DesignSlot[] =>
    samples.map((sample, i) => ({ id: `text-${i + 1}`, label: labels[i] ?? t('brand_site_slot', { n: i + 1 }), sample: sample.slice(0, 600) }))

  /** A piece of the page as a part: its rules under the part's own names, its colours the design system's. */
  function rebuild(id: string, partName: string, s: Snippet, scale: number, opts: { extra?: string; ownInk?: boolean } = {}): { html: string; icons: DesignPart[] } | null {
    const made: DesignColor[] = []
    const madeOf: { hex: string; id: string }[] = []
    const colour = (hex: string) => {
      const at = nearest(hex, 7) ?? madeOf.find((x) => x.hex === hex)?.id
      if (at) return v(at)
      const next = `${id}-${made.length + 1}`
      made.push({ id: next, name: `${partName} ${made.length + 1}`.slice(0, 80), use: t('brand_site_only_use', { part: partName }), value: hex, only: [id] })
      madeOf.push({ hex, id: next })
      return v(next)
    }
    const root = s.rules.length - 1
    let fits = true
    const lines = s.rules.map((rule, i) => {
      const drawn = rule
        .replace(/font\(([^|]*)\|(mono|text)\)/g, (_a, family: string, kind: string) => `var(--font-${fontOf(family, kind === 'mono')})`)
        .replace(/background-image:([^;]+)/g, (_a, gradient: string) => {
          if (gradient.length > 300) {
            fits = false
            return ''
          }
          const had = made.find((c) => c.value === gradient)
          if (had) return `background-image:${v(had.id)}`
          const next = i === root ? `${id}-ground` : `${id}-${made.length + 1}`
          made.push({ id: next, name: (i === root ? partName : `${partName} ${made.length + 1}`).slice(0, 80), use: t('brand_site_only_use', { part: partName }), value: gradient, only: [id] })
          return `background-image:${v(next)}`
        })
        .replace(/#[0-9a-f]{6}\b/g, colour)
      return `.${id}-s${i}{${drawn}}`
    })
    if (!fits || made.length > 6) return null
    colors.push(...made)
    const icons = s.icons.map((html, i): DesignPart => ({ id: `${id}-icon-${i + 1}`, name: t('brand_site_icon_of', { part: partName }).slice(0, 80), use: '', channel: 'canvas', html, slots: [], ownColors: true }))
    const html = s.html
      .replace(/class="s(\d+)"/g, (_a, n: string) => `class="${id}-s${n}"`)
      .replace(/\{\{> icon-(\d+)\}\}/g, (_a, n: string) => `{{> ${id}-icon-${Number(n) + 1}}}`)
      .replace(/^<(\w+) class="/, `<$1 class="${id} `)
    cssOf(id, [...lines, `.${id}{--k:calc(${round(scale)} * var(--u));${opts.extra ?? ''}}`])
    return { html, icons }
  }

  // The logo: the site's own drawing in the colour of the text around it, else a picture of it.
  const pictures: Record<string, string> = {}
  const logoPart = (html: string): DesignPart => ({ id: 'logo', name: 'Logo', use: t('brand_ds_base_logo_use'), channel: 'canvas', html, slots: [], required: true, ownColors: true })
  if (m.logo?.snippet && m.logo.snippet.slots.length === 0) {
    const s = m.logo.snippet
    const root = s.rules.length - 1
    const own = /(?:^|;)color:(#[0-9a-f]{6})/.exec(s.rules[root]!)?.[1]
    const drawn: Snippet = { ...s, rules: s.rules.map((r, i) => (i === root ? r.replace(/(^|;)color:[^;]+/, '$1').replace(/;?text-decoration:[^;]+/, '').replace(/;;/g, ';') : own ? r.replaceAll(own, 'currentColor') : r)) }
    const whole = drawn.html
      .replace(/class="s(\d+)"/g, (_a, n: string) => `class="logo-s${n}"`)
      .replace(/\{\{> icon-(\d+)\}\}/g, (_a, n: string) => drawn.icons[Number(n)]!)
    // A drawing in one colour (or shades nobody tells apart) takes the letters' colour, so it reads on dark areas too.
    const PAINT = /(fill|stroke)="(#[0-9a-f]{6})"/gi
    const paints = [...whole.matchAll(PAINT)].map((x) => x[2]!.toLowerCase())
    const html = (paints.every((hex) => distance(hex, paints[0]!) < 12) ? whole.replace(PAINT, '$1="currentColor"') : whole)
      .replace(/^<(\w+) class="/, '<$1 class="logo ')
    const lines = drawn.rules.map((r, i) => `.logo-s${i}{${r.replace(/font\(([^|]*)\|(mono|text)\)/g, (_a, family: string, kind: string) => `var(--font-${fontOf(family, kind === 'mono')})`)}}`)
    cssOf('logo', [...lines, `.logo{--k:calc(${round(clamp(68 / Math.max(m.logo.height, 1), 0.6, 3))} * var(--u));align-self:flex-start;white-space:nowrap;padding:0}`])
    parts.push(logoPart(html))
  } else {
    if (m.logo?.png) pictures[input.logoName] = m.logo.png
    const name = input.companyName.replace(/[&<>"'{}]/g, '').trim()
    const picture = m.logo?.png ? input.logoName : input.hasLogo ? COMPANY_LOGO : null
    cssOf('logo', [
      `.logo{display:inline-flex;align-items:center;align-self:flex-start;font:600 calc(38 * var(--u)) / 1 var(--font-sans)}`,
      `.logo img{display:block;height:calc(76 * var(--u));max-width:calc(460 * var(--u));object-fit:contain;object-position:left}`,
    ])
    parts.push(logoPart(`<div class="logo">${picture ? `<img src="asset:${picture}" alt="${name}">` : name || 'Logo'}</div>`))
  }
  const logoIsPicture = pictures[input.logoName] !== undefined || (!m.logo?.snippet && input.hasLogo)

  // Buttons.
  const labelSize = 34
  const pill = (id: string, b: MeasuredButton, name: string, use: string) => {
    const k = labelSize / b.size
    const look = [
      'display:inline-flex;align-items:center;white-space:nowrap',
      `padding:calc(${round((clamp((b.height - b.size * 1.2) / 2, 6, 24)) * k, 1)} * var(--u)) calc(${round(clamp(b.padX, 12, 40) * k, 1)} * var(--u))`,
      `border-radius:${b.radius >= 999 ? '999px' : `calc(${round(b.radius * k, 1)} * var(--u))`}`,
      b.fill ? `background:${v(nearest(b.fill, 12) ?? 'main')}` : '',
      b.line ? `box-shadow:inset 0 0 0 calc(${round(clamp(k, 2, 3), 1)} * var(--u)) ${v(nearest(b.line, 12) ?? textId)}` : '',
      `color:${b.fill ? (nearest(b.text, 7) ? v(nearest(b.text, 7)!) : inkOn(b.fill)) : v(nearest(b.text, 7) ?? textId)}`,
      b.caps ? 'text-transform:uppercase' : '',
    ]
    cssOf(id, [`.${id}{${look.filter(Boolean).join(';')}}`])
    parts.push({ id, name, use, channel: 'canvas', html: `<span class="${id} t-label">{{text}}</span>`, slots: [{ id: 'text', label: t('brand_ds_base_type_text'), sample: b.words.slice(0, 60) }] })
  }
  if (button) pill('pill', button, t('brand_site_button'), t('brand_ds_base_pill_use'))
  else {
    cssOf('pill', [`.pill{display:inline-flex;align-items:center;padding:calc(24 * var(--u)) calc(42 * var(--u));border-radius:calc(${clamp((roles.tile ?? m.boxes[0])?.radius ?? 0, 0, 40)} * var(--u));background:${v('main')};color:${inkOn(main)}}`])
    parts.push({ id: 'pill', name: t('brand_site_button'), use: t('brand_ds_base_pill_use'), channel: 'canvas', html: '<span class="pill t-label">{{text}}</span>', slots: [{ id: 'text', label: t('brand_ds_base_type_text'), sample: t('brand_ds_base_button_sample') }] })
  }
  // Without a fill of its own or an outline there is nothing of it to draw.
  if (roles.secondButton && (roles.secondButton.line || (roles.secondButton.fill && nearest(roles.secondButton.fill, 4) !== 'background'))) pill('pill-line', roles.secondButton, t('brand_site_button_2'), t('brand_site_button_2_use'))

  // Tiles: title and text on every ground the site has them on, and the one with its icon.
  const tile = roles.tile
  const width = 904
  /** Filling the post's width, with a title no bigger than fits beside another box. */
  const boxScale = (b: MeasuredBox, s: Snippet) => {
    const letters = Math.max(...s.rules.flatMap((r) => [...r.matchAll(/font-size:calc\(([\d.]+)/g)].map((x) => Number(x[1]))), 16)
    return clamp(Math.min(width / b.width, 52 / letters), 1, 2.2)
  }
  const tileName = t('brand_ds_base_tile')
  const tileLabels = [t('brand_ds_base_title'), t('brand_ds_base_type_text')]
  if (tile?.plain && tile.plain.slots.length === 2) {
    const s = tile.plain
    const root = s.rules.length - 1
    // Letters and ground of a tile are its own variables, so the same tile comes on other grounds too.
    const own = /(?:^|;)color:(#[0-9a-f]{6})/.exec(s.rules[root]!)?.[1] ?? text
    const drawn: Snippet = { ...s, rules: s.rules.map((r, i) => (i === root ? r.replace(/background-color:[^;]+/, 'background:var(--tile-ground)') : r).replaceAll(own, 'var(--tile-ink)').replace(/font-size:(calc\([^)]*var\(--k\)\))/, 'font-size:max($1, calc(28 * var(--u)))')) }
    const groundId = nearest(tile.fill, 7) ?? 'box'
    const made = rebuild('tile', tileName, drawn, boxScale(tile, s), { extra: `width:100%;--tile-ground:${v(groundId)};--tile-ink:${inkOn(tile.fill)}` })
    if (made) {
      const example = tile.examples[0]
      const slots = slotsOf([example?.[0] ?? s.slots[0]!, example?.[1] ?? s.slots[1]!], tileLabels)
      css.splice(css.length - 1, 0, `.tile > :first-child{margin-top:0}`)
      parts.push({ id: 'tile', name: tileName, use: t('brand_ds_base_tile_use'), channel: 'canvas', html: made.html, slots })
      const grounds = [...new Set(tile.otherFills.map((hex) => nearest(hex, 7)).filter((x): x is string => x !== null && x !== groundId && x !== 'background'))].slice(0, 3)
      grounds.forEach((ground, i) => {
        const id = `tile-${slug(ground)}`
        const colorName = colors.find((c) => c.id === ground)!.name
        const from = tile.examples[i + 1] ?? example
        cssOf(id, [`.tile.${id}{--tile-ground:${v(ground)};--tile-ink:${inkOn(hexOfId(ground))}}`])
        parts.push({ id, name: t('brand_site_tile_in', { color: colorName }), use: t('brand_site_tile_in_use'), channel: 'canvas', html: made.html.replace('class="tile ', `class="tile ${id} `), slots: slotsOf([from?.[0] ?? s.slots[0]!, from?.[1] ?? s.slots[1]!], tileLabels) })
      })
    }
  }
  if (tile?.snippet && tile.snippet.html.includes('<svg') && tile.snippet.slots.length <= 6) {
    const name = t('brand_site_tile_icon')
    const made = rebuild('tile-icon', name, tile.snippet, boxScale(tile, tile.snippet), { extra: 'width:100%' })
    if (made) parts.push(...made.icons, { id: 'tile-icon', name, use: t('brand_site_tile_icon_use'), channel: 'canvas', html: made.html, slots: slotsOf(tile.snippet.slots) })
  }

  const single = (id: string, b: MeasuredBox | null, name: string, use: string, tallest: number) => {
    if (!b?.snippet) return
    const scale = clamp(Math.min(width / b.width, tallest / b.height), 1, 2.2)
    const made = rebuild(id, name, b.snippet, scale, { extra: `width:calc(${Math.round(b.width * scale)} * var(--u));max-width:100%` })
    if (made) parts.push(...made.icons, { id, name, use, channel: 'canvas', html: made.html, slots: slotsOf(b.snippet.slots) })
  }
  single('notice', roles.notice, t('brand_site_notice'), t('brand_site_notice_use'), 420)
  // A one-off card is called what it says first.
  single('highlight', roles.highlight, roles.highlight?.snippet?.slots[0]?.slice(0, 60) || t('brand_site_highlight'), t('brand_site_highlight_use'), 780)

  if (m.marker) {
    const id = nearest(m.marker.fill, 7)
    if (id && id !== 'background') {
      cssOf('marker', [`.marker{padding:0 .18em;border-radius:${round(clamp(m.marker.radius / 16, 0, 0.5))}em;background:${v(id)};color:${inkOn(m.marker.fill)};-webkit-box-decoration-break:clone;box-decoration-break:clone}`])
      parts.push({ id: 'marker', name: t('brand_site_marker'), use: t('brand_site_marker_use'), channel: 'canvas', html: '<span class="marker">{{text}}</span>', slots: [{ id: 'text', label: t('brand_ds_base_type_text'), sample: m.marker.words }] })
    }
  }
  if (m.twoTone) {
    const tone = (value: string) => {
      const id = colors.find((c) => c.value === value)?.id ?? (alphaOf(value) === 1 ? nearest(value, 7) : null)
      return id && id !== 'background' ? v(id) : null
    }
    const [a, b] = [tone(m.twoTone.first), tone(m.twoTone.second)]
    if (a && b && a !== b) {
      cssOf('two-tone', [`.two-tone-a{color:${a}}`, `.two-tone-b{color:${b}}`])
      parts.push({
        id: 'two-tone',
        name: t('brand_site_two_tone'),
        use: t('brand_site_two_tone_use'),
        channel: 'canvas',
        html: '<h1 class="t-headline-2 two-tone"><span class="two-tone-a">{{first}}</span> <span class="two-tone-b">{{second}}</span></h1>',
        slots: [
          { id: 'first', label: t('brand_site_two_tone_first'), sample: m.twoTone.firstWords },
          { id: 'second', label: t('brand_site_two_tone_second'), sample: m.twoTone.secondWords },
        ],
      })
    }
  }

  // The area in the opposite brightness, with its glow.
  const opposite = m.sections.filter((s) => !s.gradient && wcagContrast(s.fill, bg) > 7).sort((a, b) => Number(b.glow !== null) - Number(a.glow !== null) || b.height - a.height)[0]
  const darkId = opposite ? nearest(opposite.fill, 7) : null
  const dark = opposite && darkId && darkId !== 'background' ? opposite : null
  if (dark) {
    const glow = dark.glow && dark.glow.length <= 300 ? dark.glow : null
    if (glow) colors.push({ id: 'glow', name: t('brand_site_glow'), use: t('brand_site_only_use', { part: t('brand_site_dark') }), value: glow, only: ['dark'] })
    const letters = inkOn(dark.fill)
    cssOf('dark', [
      `.dark{display:flex;flex-direction:column;justify-content:center;gap:calc(36 * var(--u));width:100%;padding:calc(72 * var(--u)) calc(64 * var(--u));border-radius:calc(${round(clamp(dark.radius * 1.6, 0, 64), 0)} * var(--u));background-color:${v(darkId!)};${glow ? `background-image:${v('glow')};` : ''}color:${letters}}`,
      `.dark .t-text{color:color-mix(in srgb, currentColor 74%, transparent)}`,
      `.dark-full{position:absolute;inset:0;display:flex;flex-direction:column;gap:calc(56 * var(--u));padding:inherit;color:${letters}}`,
      `.dark-full > .dark{position:absolute;inset:0;border-radius:0;padding:inherit;padding-top:calc(200 * var(--u))}`,
      `.dark-full > .logo{position:relative;z-index:1}`,
    ])
    const own = m.says.find((s) => distance(s.ground, dark.fill) < 5)
    parts.push({
      id: 'dark',
      name: t('brand_site_dark'),
      use: t('brand_site_dark_use'),
      channel: 'canvas',
      html: '<div class="dark"><h1 class="t-headline-2">{{headline}}</h1><p class="t-text">{{text}}</p></div>',
      slots: [
        { id: 'headline', label: t('brand_ds_base_headline'), sample: own?.headline ?? t('brand_ds_base_headline_sample') },
        { id: 'text', label: t('brand_ds_base_type_text'), sample: own?.text ?? t('brand_ds_base_text_sample') },
      ],
    })
  }

  // ── Text sizes ────────────────────────────────────────────────────────────
  const h1 = top
  const sub = headings.filter((x) => h1 && x.size < h1.size * 0.9 && x.size > h1.size * 0.45).sort((a, b) => b.letters - a.letters)[0]
  const small = headings.filter((x) => x.size <= (sub?.size ?? h1?.size ?? 0) * 0.75 && x.size >= 18).sort((a, b) => b.letters - a.letters)[0]
  const onSite = (px: number, use: string) => `${use}. ${t('brand_site_on_site', { px: round(px, 0) })}`
  const step = (id: string, name: string, use: string, x: { family: string; mono: boolean; size: number; line: number; tracking: number; weight: number }, canvas: number, email: number): DesignType => ({
    id, name, use: onSite(x.size, use), font: fontOf(x.family, x.mono), canvas: Math.round(canvas), email: Math.round(email),
    lineHeight: clamp(x.line, 0.95, canvas > 44 ? 1.25 : 1.8), tracking: clamp(x.tracking, -0.08, 0.3), weight: clamp(Math.round(x.weight / 100) * 100, 100, 900),
  })
  const type: DesignType[] = []
  const heads = h1 ?? { family: display, mono: false, size: 48, line: 1.1, tracking: 0, weight: 600 }
  type.push(step('headline', t('brand_ds_base_type_headline'), t('brand_ds_base_type_headline_use'), heads, 104, clamp(heads.size * 0.45, 26, 36)))
  const second = sub ?? heads
  type.push(step('headline-2', t('brand_site_headline_2'), t('brand_site_headline_2_use'), second, clamp(104 * (sub ? sub.size / heads.size : 0.72), 60, 84), clamp(second.size * 0.5, 22, 28)))
  if (small) type.push(step('headline-3', t('brand_site_headline_3'), t('brand_site_headline_3_use'), small, 48, clamp(small.size, 18, 22)))
  const run = running ?? { family: sans, mono: false, size: 16, line: 1.5, tracking: 0, weight: 400 }
  type.push(step('text', t('brand_ds_base_type_text'), t('brand_ds_base_type_text_use'), run, 40, clamp(run.size, 14, 18)))
  const label = button ? { family: button.family, mono: button.mono, size: button.size, line: 1.2, tracking: button.tracking, weight: button.weight } : { ...run, line: 1.2, weight: 500 }
  type.push(step('label', t('brand_ds_base_type_label'), t('brand_ds_base_type_label_use'), label, labelSize, clamp(label.size, 12, 16)))

  // ── Layouts, in the site's own words ──────────────────────────────────────
  const has = (id: string) => parts.some((p) => p.id === id)
  const stage = (inner: string) => `{{> logo}}<div class="stage">${inner}</div>`
  const head = (sample: string): DesignSlot => ({ id: 'headline', label: t('brand_ds_base_headline'), sample })
  const say1 = m.says.find((s) => s.text !== null && distance(s.ground, bg) < 5) ?? m.says[0]
  const layouts: DesignLayout[] = [
    {
      id: 'statement', name: t('brand_ds_base_statement'), use: t('brand_ds_base_statement_use'), channel: 'canvas',
      html: stage('<h1 class="t-headline">{{headline}}</h1><p class="t-text lead">{{text}}</p>'),
      slots: [head(say1?.headline ?? t('brand_ds_base_headline_sample')), { id: 'text', label: t('brand_ds_base_type_text'), sample: say1?.text ?? t('brand_ds_base_text_sample') }],
    },
  ]
  if (has('tile')) {
    const strong = parts.find((p) => p.id.startsWith('tile-') && p.id !== 'tile-icon' && !p.ownColors)?.id ?? 'tile'
    const [a, b] = [tile!.examples[0], tile!.examples[1] ?? tile!.examples[0]]
    layouts.push({
      id: 'two-points', name: t('brand_ds_base_two_points'), use: t('brand_ds_base_two_points_use'), channel: 'canvas',
      html: stage(`<h1 class="t-headline-2">{{headline}}</h1>{{> tile text-1=title-a text-2=text-a}}{{> ${strong} text-1=title-b text-2=text-b}}`),
      slots: [
        head([...m.says].filter((s) => s !== say1 && distance(s.ground, bg) < 5).sort((x, y) => x.headline.length - y.headline.length)[0]?.headline ?? t('brand_ds_base_headline_sample')),
        { id: 'title-a', label: t('brand_ds_base_point_a_title'), sample: a?.[0] ?? t('brand_ds_base_tile_a') },
        { id: 'text-a', label: t('brand_ds_base_point_a'), sample: a?.[1] ?? t('brand_ds_base_tile_a_sample') },
        { id: 'title-b', label: t('brand_ds_base_point_b_title'), sample: b?.[0] ?? t('brand_ds_base_tile_b') },
        { id: 'text-b', label: t('brand_ds_base_point_b'), sample: b?.[1] ?? t('brand_ds_base_tile_b_sample') },
      ],
    })
  }
  const pillSample = parts.find((p) => p.id === 'pill')!.slots[0]!.sample
  layouts.push(
    has('two-tone')
      ? {
          id: 'question', name: t('brand_ds_base_question'), use: t('brand_ds_base_question_use'), channel: 'canvas',
          html: stage('{{> two-tone first=first second=second}}{{> pill text=button}}'),
          slots: [...parts.find((p) => p.id === 'two-tone')!.slots, { id: 'button', label: t('brand_ds_base_button'), sample: pillSample }],
        }
      : {
          id: 'question', name: t('brand_ds_base_question'), use: t('brand_ds_base_question_use'), channel: 'canvas',
          html: stage('<h1 class="t-headline">{{headline}}</h1>{{> pill text=button}}'),
          slots: [head(t('brand_ds_base_question_sample')), { id: 'button', label: t('brand_ds_base_button'), sample: pillSample }],
        },
  )
  // A picture of a logo made for the light page can't be read on the dark one.
  if (has('dark') && !logoIsPicture)
    layouts.push({ id: 'dark-statement', name: t('brand_site_dark_statement'), use: t('brand_site_dark_use'), channel: 'canvas', html: '<div class="dark-full">{{> dark headline=headline text=text}}{{> logo}}</div>', slots: parts.find((p) => p.id === 'dark')!.slots })
  if (has('highlight')) {
    const part = parts.find((p) => p.id === 'highlight')!
    layouts.push({ id: 'with-highlight', name: part.name, use: part.use, channel: 'canvas', html: stage('{{> highlight}}'), slots: [] })
  }

  // ── The tokens every style has ────────────────────────────────────────────
  const soft = box ?? flatten(withAlpha(text, 0.06), bg)
  const line = m.line ? flatten(m.line.color, bg) : flatten(withAlpha(text, 0.12), bg)
  const strongest = accent ?? soft
  const on = (ground: string) => readable(ground, [text, bg, '#000000', '#ffffff'])
  const radius = tile?.radius ?? m.boxes[0]?.radius ?? button?.radius ?? 0
  const cssVars: Record<string, string> = {
    ...PLAIN_TOKENS,
    '--background': bg, '--foreground': text, '--card': bg, '--card-foreground': text, '--popover': bg, '--popover-foreground': text,
    '--primary': main, '--primary-foreground': onMain, '--secondary': soft, '--secondary-foreground': on(soft), '--muted': soft,
    '--muted-foreground': flatten(bodyValue, bg), '--accent': strongest, '--accent-foreground': on(strongest), '--border': line, '--input': line, '--ring': main,
    '--radius': `${round(clamp(radius, 0, 32) / 16, 3)}rem`,
    '--font-sans': stack(sans, 'sans-serif'), '--font-display': stack(display, 'sans-serif'), '--font-mono': mono ? stack(mono, 'monospace') : stack(sans, 'sans-serif'),
  }

  const design = {
    colors: colors.slice(0, 60),
    type,
    minCanvasText: 28,
    css: css.join('\n'),
    parts,
    layouts,
    rules: base.rules,
    email: { background: box ? 'var(--muted)' : 'var(--background)', cardRadius: Math.round(clamp(radius, 0, 32)) },
  } satisfies DesignInput
  const finished = designSchema.parse(design)
  assertDrawable(finished)

  const corners = [...m.sections.map((s) => s.radius), ...m.boxes.map((b) => b.radius), button?.radius ?? 0].filter((r) => r > 0).map((r) => (r >= 100 ? 999 : Math.round(r)))
  return siteStyleSchema.parse({
    cssVars,
    design: finished,
    pictures,
    shape: { corners: [...new Set(corners)].sort((a, b) => b - a).slice(0, 5), inside: tile?.padding ?? null, between: tile?.gap ? Math.round(tile.gap) : null, iconStroke: m.iconStroke },
  })
}

/**
 * The style without some of its colours and parts. A part goes with a colour it is painted in, a layout with a
 * part it is made of; what every piece needs (KEPT) stays.
 */
export function leaveOut(style: SiteStyle, ids: readonly string[]): SiteStyle {
  const out = new Set(ids.filter((id) => !KEPT.includes(id)))
  const { design } = style
  const block = (id: string) => new RegExp(`/\\* ${id} \\*/[\\s\\S]*?/\\* end ${id} \\*/\\n?`)
  const uses = (html: string) => [...html.matchAll(/\{\{\s*>\s*([a-z][a-z0-9-]*)/g)].map((x) => x[1]!)
  for (const p of design.parts) {
    const painted = [...(block(p.id).exec(design.css)?.[0] ?? '').matchAll(/var\(--ds-([a-z0-9-]+)\)/g)].map((x) => x[1]!)
    if (!KEPT.includes(p.id) && painted.some((c) => out.has(c) && design.colors.some((x) => x.id === c))) out.add(p.id)
  }
  // A tile on another ground is drawn with the tile's rules.
  if (out.has('tile')) for (const p of design.parts) if (/class="tile /.test(p.html)) out.add(p.id)
  const icons = design.parts.filter((p) => /-icon-\d+$/.test(p.id) && out.has(p.id.replace(/-icon-\d+$/, ''))).map((p) => p.id)
  for (const id of icons) out.add(id)
  const parts = design.parts.filter((p) => !out.has(p.id))
  const alive = new Set(parts.map((p) => p.id))
  let css = design.css
  for (const p of design.parts) if (out.has(p.id)) css = css.replace(block(p.id), '')
  const colors = design.colors.filter((c) => !out.has(c.id) && (!c.only || c.only.some((id) => alive.has(id))))
  // Outside the parts only the running text has a colour that can go: it takes the text's.
  if (out.has('body')) css = css.replaceAll('var(--ds-body)', 'var(--foreground)')
  const cssVars = out.has('accent') ? { ...style.cssVars, '--accent': style.cssVars['--muted']!, '--accent-foreground': style.cssVars['--secondary-foreground']! } : style.cssVars
  const next = designSchema.parse({ ...design, css, colors, parts, layouts: design.layouts.filter((l) => uses(l.html).every((id) => alive.has(id))) })
  assertDrawable(next)
  return { ...style, cssVars, design: next }
}
