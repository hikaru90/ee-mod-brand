import { designCss, page, RESET, still, unitOf, withAssets, type AssetUrl, type DesignStyle } from '../design/document'
import { escapeText, expandHtml, layoutHtml } from '../design/expand'
import type { Design } from '../design/types'
import { socialFormat } from '../social/types'
import { placeCuts } from './timeline'
import type { Film, FilmFileKind, Picture } from './types'

/**
 * A drawing's own names (a clip path, a gradient) are one per page: the same part in two cuts would point at the
 * first cut's, which is hidden then. Each cut gets its own.
 */
const ownIds = (html: string, cut: string) =>
  html.replace(/\bid="([^"]+)"/g, `id="${cut}--$1"`).replace(/url\(#([^)]+)\)/g, `url(#${cut}--$1)`).replace(/href="#([^"]+)"/g, `href="#${cut}--$1"`)

/** Where a file of the film library is for the page that draws it; null when it is gone. */
export type FilmFileAt = (name: string) => { kind: FilmFileKind; url: string } | null

/** A card in place of a picture that is still to be made: plain grey, nobody takes it for the finished film. */
const card = (words: string) => `<div class="film-note"><p>${escapeText(words)}</p></div>`

/**
 * All cuts of a film as one page, on top of each other, each at rest. Nothing in it moves by itself: stage.ts
 * puts the moves on it, the same way in the editor's preview and in the headless browser.
 */
export function filmDocument(input: { film: Film; design: Design; style: DesignStyle; fontCss: string; assets: AssetUrl; files: FilmFileAt; missing: (file: string) => string; /** Only this cut, at rest: its picture in a list. */ only?: string }): string {
  const { film, design } = input
  const { width, height } = socialFormat(film.format)
  const css = `${RESET}
html,body{width:${width}px;height:${height}px;overflow:hidden}
.canvas{--u:${unitOf(film.format)}px;position:absolute;inset:0;width:${width}px;height:${height}px;overflow:hidden;font-family:var(--font-sans)}
${designCss(design, input.style)}
.film-cut{--u:${unitOf(film.format)}px;position:absolute;inset:0;overflow:hidden;visibility:hidden}
.film-cut>.canvas{position:absolute}
.film-cut>.film-over{background:none}
.film-file{position:absolute;inset:0;background:#000}
.film-file>video::-webkit-media-controls{display:none!important}
.film-file>*{display:block;width:100%;height:100%;max-width:none}
.film-note{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:calc(110 * var(--u));background:#d6d6d6;color:#3a3a3a;text-align:center;font:500 calc(46 * var(--u))/1.35 var(--font-sans),sans-serif}
${still}`
  const drawn = (slide: Extract<Picture, { layout: string } | { html: string }>, extra = '') => {
    const html = 'html' in slide ? expandHtml(design, 'canvas', slide.html) : layoutHtml(design, 'canvas', slide.layout, slide.slots)
    return `<div class="canvas${extra}" data-format="${film.format}">${html}</div>`
  }
  const inside = (slide: Picture, at: { start: number; end: number }): string => {
    if ('note' in slide) return card(slide.note)
    if (!('file' in slide)) return drawn(slide)
    const file = input.files(slide.file)
    const media =
      !file || file.kind === 'music'
        ? card(input.missing(slide.file))
        : file.kind === 'clip'
          ? `<div class="film-file"><video src="${file.url}${input.only ? `#t=${slide.from + 0.05}` : ''}" muted playsinline preload="${input.only ? 'metadata' : 'auto'}" data-from="${slide.from}" data-start="${at.start}" data-end="${at.end}" style="object-fit:${slide.fit}"></video></div>`
          : `<div class="film-file"><img src="${file.url}" alt="" style="object-fit:${slide.fit}"></div>`
    return media + (slide.over ? drawn(slide.over, ' film-over') : '')
  }
  const cuts = placeCuts(film).filter((at) => !input.only || at.id === input.only).map((at) => `<div class="film-cut"${input.only ? ' style="visibility:visible"' : ''} data-cut="${at.id}">${ownIds(inside(film.cuts[at.index]!.slide, at), at.id)}</div>`)
  return page({ css: withAssets(css, input.assets), fontCss: input.fontCss, body: withAssets(cuts.join(''), input.assets) })
}
