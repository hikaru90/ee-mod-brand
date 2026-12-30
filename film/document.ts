import { designCss, page, RESET, still, unitOf, withAssets, type AssetUrl, type DesignStyle } from '../design/document'
import { expandHtml, layoutHtml } from '../design/expand'
import type { Design } from '../design/types'
import { socialFormat } from '../social/types'
import type { Film } from './types'

/**
 * A drawing's own names (a clip path, a gradient) are one per page: the same part in two cuts would point at the
 * first cut's, which is hidden then. Each cut gets its own.
 */
const ownIds = (html: string, cut: string) =>
  html.replace(/\bid="([^"]+)"/g, `id="${cut}--$1"`).replace(/url\(#([^)]+)\)/g, `url(#${cut}--$1)`).replace(/href="#([^"]+)"/g, `href="#${cut}--$1"`)

/**
 * All cuts of a film as one page, on top of each other, each at rest. Nothing in it moves by itself: stage.ts
 * puts the moves on it, the same way in the editor's preview and in the headless browser.
 */
export function filmDocument(input: { film: Film; design: Design; style: DesignStyle; fontCss: string; assets: AssetUrl }): string {
  const { film, design } = input
  const { width, height } = socialFormat(film.format)
  const css = `${RESET}
html,body{width:${width}px;height:${height}px;overflow:hidden}
.canvas{--u:${unitOf(film.format)}px;position:absolute;inset:0;width:${width}px;height:${height}px;overflow:hidden;font-family:var(--font-sans);visibility:hidden}
${designCss(design, input.style)}
.canvas{position:absolute}
${still}`
  const cuts = film.cuts.map(({ id, slide }) => {
    const html = 'html' in slide ? expandHtml(design, 'canvas', slide.html) : layoutHtml(design, 'canvas', slide.layout, slide.slots)
    return `<div class="canvas" data-format="${film.format}" data-cut="${id}">${ownIds(html, id)}</div>`
  })
  return page({ css: withAssets(css, input.assets), fontCss: input.fontCss, body: withAssets(cuts.join(''), input.assets) })
}
