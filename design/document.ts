import { fontFamilies, toCssText, withFontFallbacks } from 'eigen-sdk/official/brand-theme'
import { socialFormat, type SocialFormatId } from '../social/types'
import type { Design, DesignType } from './types'

/**
 * A piece of the design system as a page of its own: the canvas of a social format at its true pixels, a
 * part alone, or an email. The same page is what the previews show and what the headless browser draws, so
 * what someone sees is what they get. The page may load the box's own files only and runs nothing (its own
 * policy says so); pictures and fonts are named (`asset:<name>`) and resolved by whoever builds it.
 */

export type DesignStyle = { cssVars: Record<string, string> }
/** The address of a named picture (a URL of this box, or a data URL); null when there is none. */
export type AssetUrl = (name: string) => string | null

const POLICY = "default-src 'none'; img-src 'self' data:; media-src 'self' data:; font-src 'self' data:; style-src 'unsafe-inline'"
export const RESET = `*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}html,body{background:transparent;-webkit-font-smoothing:antialiased;-webkit-text-size-adjust:100%}img,svg{max-width:100%}`
const FONT_TOKEN = { display: '--font-display', sans: '--font-sans', mono: '--font-mono' } as const

export function withAssets(text: string, url: AssetUrl): string {
  return text.replace(/asset:([a-z][a-z0-9-]*)/g, (whole, name: string) => url(name) ?? whole)
}

/** The names of the pictures a text uses. */
export const assetsIn = (text: string): string[] => [...new Set([...text.matchAll(/asset:([a-z][a-z0-9-]*)/g)].map((m) => m[1]!))]

const typeRule = (t: DesignType) =>
  `.t-${t.id}{font-family:var(${FONT_TOKEN[t.font]});font-size:calc(${t.canvas} * var(--u));line-height:${t.lineHeight};letter-spacing:${t.tracking}em;font-weight:${t.weight}}`

/** The style's tokens, the design system's colours as `--ds-<id>` and its text sizes as `.t-<id>`. */
export function designCss(design: Design, style: DesignStyle): string {
  const tokens = withFontFallbacks({ '--font-display': style.cssVars['--font-sans'] ?? 'sans-serif', '--font-mono': 'monospace', ...style.cssVars })
  const colors = Object.fromEntries(design.colors.map((c) => [`--ds-${c.id}`, c.value]))
  return `${toCssText({ ...tokens, ...colors }, ':root')}\n${design.type.map(typeRule).join('\n')}\n${design.css}`
}

const noClose = (css: string) => css.replace(/<\//g, '<\\/')

export function page(input: { css: string; fontCss: string; body: string; lang?: string }): string {
  return `<!doctype html><html lang="${input.lang ?? 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${POLICY}"><style>${noClose(input.fontCss)}</style><style>${noClose(input.css)}</style></head><body>${input.body}</body></html>`
}

export type CanvasInput = {
  design: Design
  style: DesignStyle
  /** Finished markup (expand.ts). */
  html: string
  format: SocialFormatId
  fontCss: string
  assets: AssetUrl
  /** false: every part shows its final state (a picture); true: it moves. */
  motion: boolean
}

/** One unit is a pixel on a 1080 wide canvas; the flat link format is drawn smaller. */
export const unitOf = (format: SocialFormatId) => (format === 'landscape' ? 0.62 : socialFormat(format).width / 1080)
export const still = '*,*::before,*::after{animation:none!important;transition:none!important}'

export function canvasDocument(input: CanvasInput): string {
  const { width, height } = socialFormat(input.format)
  const css = `${RESET}
html,body{width:${width}px;height:${height}px;overflow:hidden}
.canvas{--u:${unitOf(input.format)}px;position:relative;width:${width}px;height:${height}px;overflow:hidden;font-family:var(--font-sans)}
${designCss(input.design, input.style)}
${input.motion ? `@media(prefers-reduced-motion:reduce){${still}}` : still}`
  return page({ css: withAssets(css, input.assets), fontCss: input.fontCss, body: withAssets(`<div class="canvas" data-format="${input.format}">${input.html}</div>`, input.assets) })
}

/** A part on its own, drawn small on a clear ground (the page's list of parts). */
export function partDocument(input: Omit<CanvasInput, 'format'> & { scale?: number }): string {
  const css = `${RESET}
html,body{height:100%}
body{display:flex;align-items:center;justify-content:center;padding:12px;overflow:hidden}
.canvas{--u:${input.scale ?? 0.4}px;display:block!important;padding:0!important;background:none!important;width:auto;max-width:100%;font-family:var(--font-sans)}
${designCss(input.design, input.style)}
${input.motion ? `@media(prefers-reduced-motion:reduce){${still}}` : still}`
  return page({ css: withAssets(css, input.assets), fontCss: input.fontCss, body: withAssets(`<div class="canvas">${input.html}</div>`, input.assets) })
}

/** An email built from email parts, the way the email studio frames it (its own shell renders the real one). */
export function emailDocument(input: { design: Design; style: DesignStyle; html: string; fontCss: string; assets: AssetUrl }): string {
  const { email } = input.design
  const css = `${RESET}
${designCss(input.design, input.style)}
body{background:${email.background ?? 'var(--background)'};padding:24px 12px;color:var(--foreground);font:400 16px/1.5 var(--font-sans)}
.card{max-width:620px;margin:0 auto;overflow:hidden;background:var(--card);border-radius:${email.cardRadius ?? 0}px}
table{border-collapse:collapse}`
  return page({ css: withAssets(css, input.assets), fontCss: input.fontCss, body: withAssets(`<div class="card">${input.html}</div>`, input.assets) })
}

/** The font families a piece is drawn with: display, sans and mono of the style. */
export function designFamilies(style: DesignStyle): string[] {
  return ['--font-display', '--font-sans', '--font-mono'].flatMap((token) => (style.cssVars[token] ? fontFamilies(style.cssVars[token]!).slice(0, 1) : []))
}
