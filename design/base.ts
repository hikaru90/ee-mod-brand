import type { Locale } from 'eigen-sdk/official'
import { said, say } from '../said'
import type { BrandServerKey } from '../server-messages'
import { COMPANY_LOGO, designSchema, type Design } from './types'

/**
 * The design system a style has before anyone wrote one: a few plain parts and layouts in the style's own
 * colours and fonts, so every company can design a post in its brand from the day it has a style. Its first
 * change (Brand › Design system, or an assistant's draft) stores it with the style.
 */

const CSS = `
.canvas { display: flex; flex-direction: column; gap: calc(56 * var(--u)); padding: calc(88 * var(--u)); background: var(--background); color: var(--foreground); }
.canvas[data-format=story] { padding-block: calc(250 * var(--u)) calc(320 * var(--u)); }
.canvas[data-format=landscape] { padding: calc(80 * var(--u)); gap: calc(32 * var(--u)); }
.canvas :empty:not(img, br, svg *) { display: none; }
.stage { flex: 1; min-height: 0; display: flex; flex-direction: column; justify-content: center; align-items: flex-start; gap: calc(44 * var(--u)); }
.t-headline { text-wrap: balance; overflow-wrap: break-word; }
.logo { display: inline-flex; align-items: center; align-self: flex-start; font: 600 calc(38 * var(--u)) / 1 var(--font-sans); }
.logo img { display: block; height: calc(72 * var(--u)); max-width: calc(420 * var(--u)); object-fit: contain; object-position: left; }
.pill { display: inline-flex; align-items: center; padding: calc(26 * var(--u)) calc(44 * var(--u)); border-radius: 999px; background: var(--primary); color: var(--primary-foreground); }
.tile { width: 100%; padding: calc(44 * var(--u)); border-radius: calc(36 * var(--u)); background: var(--muted); color: var(--foreground); display: flex; flex-direction: column; gap: calc(14 * var(--u)); }
.tile b { font: 600 calc(32 * var(--u)) / 1.2 var(--font-sans); }
`.trim()

/** The texts of the base, in the language of whoever makes it. */
export function baseDesign(input: { companyName: string; hasLogo: boolean; locale: Locale }): Design {
  const t = (key: BrandServerKey) => say(said(key), input.locale)
  const name = input.companyName.replace(/[&<>"'{}]/g, '').trim()
  const slot = (id: string, label: BrandServerKey, sample: BrandServerKey) => ({ id, label: t(label), sample: t(sample) })
  const headline = slot('headline', 'brand_ds_base_headline', 'brand_ds_base_headline_sample')
  const button = slot('button', 'brand_ds_base_button', 'brand_ds_base_button_sample')
  const stage = (inner: string) => `{{> logo}}<div class="stage">${inner}</div>`
  return designSchema.parse({
    colors: [
      { id: 'main', name: t('brand_ds_base_color_main'), use: t('brand_ds_base_color_main_use'), value: 'var(--primary)' },
      { id: 'on-main', name: t('brand_ds_base_color_on_main'), use: t('brand_ds_base_color_on_main_use'), value: 'var(--primary-foreground)' },
      { id: 'background', name: t('brand_ds_base_color_background'), use: t('brand_ds_base_color_background_use'), value: 'var(--background)' },
      { id: 'text', name: t('brand_ds_base_color_text'), use: t('brand_ds_base_color_text_use'), value: 'var(--foreground)' },
      { id: 'soft', name: t('brand_ds_base_color_soft'), use: t('brand_ds_base_color_soft_use'), value: 'var(--muted)' },
      { id: 'accent', name: t('brand_ds_base_color_accent'), use: t('brand_ds_base_color_accent_use'), value: 'var(--accent)', max: 1 },
    ],
    type: [
      { id: 'headline', name: t('brand_ds_base_type_headline'), use: t('brand_ds_base_type_headline_use'), font: 'display', canvas: 104, email: 32, lineHeight: 1.08, tracking: -0.015, weight: 600 },
      { id: 'text', name: t('brand_ds_base_type_text'), use: t('brand_ds_base_type_text_use'), font: 'sans', canvas: 42, email: 16, lineHeight: 1.4, weight: 400 },
      { id: 'label', name: t('brand_ds_base_type_label'), use: t('brand_ds_base_type_label_use'), font: 'sans', canvas: 36, email: 15, lineHeight: 1.2, weight: 500 },
    ],
    minCanvasText: 28,
    css: CSS,
    parts: [
      { id: 'logo', name: 'Logo', use: t('brand_ds_base_logo_use'), channel: 'canvas', html: `<div class="logo">${input.hasLogo ? `<img src="asset:${COMPANY_LOGO}" alt="${name}">` : name || 'Logo'}</div>`, required: true, ownColors: true },
      { id: 'pill', name: t('brand_ds_base_pill'), use: t('brand_ds_base_pill_use'), channel: 'canvas', html: '<span class="pill t-label">{{text}}</span>', slots: [slot('text', 'brand_ds_base_type_text', 'brand_ds_base_button_sample')] },
      {
        id: 'tile',
        name: t('brand_ds_base_tile'),
        use: t('brand_ds_base_tile_use'),
        channel: 'canvas',
        html: '<div class="tile"><b>{{title}}</b><p class="t-text">{{text}}</p></div>',
        slots: [slot('title', 'brand_ds_base_title', 'brand_ds_base_tile_a'), slot('text', 'brand_ds_base_type_text', 'brand_ds_base_tile_a_sample')],
      },
    ],
    layouts: [
      {
        id: 'statement',
        name: t('brand_ds_base_statement'),
        use: t('brand_ds_base_statement_use'),
        channel: 'canvas',
        html: stage('<h1 class="t-headline">{{headline}}</h1><p class="t-text">{{text}}</p>'),
        slots: [headline, slot('text', 'brand_ds_base_type_text', 'brand_ds_base_text_sample')],
      },
      {
        id: 'two-points',
        name: t('brand_ds_base_two_points'),
        use: t('brand_ds_base_two_points_use'),
        channel: 'canvas',
        html: stage('<h1 class="t-headline">{{headline}}</h1>{{> tile title=title-a text=text-a}}{{> tile title=title-b text=text-b}}'),
        slots: [
          headline,
          slot('title-a', 'brand_ds_base_point_a_title', 'brand_ds_base_tile_a'),
          slot('text-a', 'brand_ds_base_point_a', 'brand_ds_base_tile_a_sample'),
          slot('title-b', 'brand_ds_base_point_b_title', 'brand_ds_base_tile_b'),
          slot('text-b', 'brand_ds_base_point_b', 'brand_ds_base_tile_b_sample'),
        ],
      },
      {
        id: 'question',
        name: t('brand_ds_base_question'),
        use: t('brand_ds_base_question_use'),
        channel: 'canvas',
        html: stage('<h1 class="t-headline">{{headline}}</h1>{{> pill text=button}}'),
        slots: [{ ...headline, sample: t('brand_ds_base_question_sample') }, button],
      },
    ],
    rules: [
      { id: 'one-message', kind: 'do', text: t('brand_ds_base_rule_one'), about: 'words' },
      { id: 'true-today', kind: 'do', text: t('brand_ds_base_rule_true'), about: 'words' },
      { id: 'only-ours', kind: 'dont', text: t('brand_ds_base_rule_only'), about: 'look' },
    ],
  })
}

/** A style to start from nothing: black on white in one typeface, every token a style needs. */
export const PLAIN_TOKENS: Record<string, string> = {
  '--background': '#ffffff',
  '--foreground': '#111111',
  '--card': '#ffffff',
  '--card-foreground': '#111111',
  '--popover': '#ffffff',
  '--popover-foreground': '#111111',
  '--primary': '#111111',
  '--primary-foreground': '#ffffff',
  '--secondary': '#efefef',
  '--secondary-foreground': '#111111',
  '--muted': '#efefef',
  '--muted-foreground': '#5c5c5c',
  '--accent': '#efefef',
  '--accent-foreground': '#111111',
  '--border': '#e2e2e2',
  '--input': '#e2e2e2',
  '--ring': '#111111',
  '--radius': '1rem',
  '--font-sans': '"Inter", sans-serif',
  '--font-display': '"Inter", sans-serif',
  '--font-mono': '"JetBrains Mono", monospace',
}
