import type { AssetUrl } from '../../design/document'
import { layoutHtml } from '../../design/expand'
import type { Design } from '../../design/types'
import type { DesignView } from '../../design/view'
import { filmDocument, type FilmFileAt } from '../../film/document'
import { fileUrl } from '../../film/film-api'
import type { Cut, Film, FilmFile, FilmFileKind, MoveKind, SoundRecipe } from '../../film/types'
import { m } from '../m'

/** What the things on the cutting desk are called, in the reader's language. */

export function cutName(cut: Cut, design: Design): string {
  const { slide } = cut
  if ('note' in slide) return m.brand_video_open_card()
  if ('file' in slide) return slide.file
  if ('html' in slide) return m.brand_video_free()
  return design.layouts.find((l) => l.id === slide.layout)?.name ?? slide.layout
}

const MOVE: Record<MoveKind, () => string> = {
  rise: m.brand_video_move_rise,
  pop: m.brand_video_move_pop,
  fade: m.brand_video_move_fade,
  draw: m.brand_video_move_draw,
  wipe: m.brand_video_move_wipe,
  type: m.brand_video_move_type,
  leave: m.brand_video_move_leave,
  track: m.brand_video_move_track,
}
export const moveName = (kind: MoveKind) => MOVE[kind]()

const RECIPE: Record<SoundRecipe, () => string> = {
  tick: m.brand_video_recipe_tick,
  key: m.brand_video_recipe_key,
  thud: m.brand_video_recipe_thud,
  swipe: m.brand_video_recipe_swipe,
  mallet: m.brand_video_recipe_mallet,
  chord: m.brand_video_recipe_chord,
  rise: m.brand_video_recipe_rise,
  glass: m.brand_video_recipe_glass,
}
export const recipeName = (recipe: SoundRecipe) => RECIPE[recipe]()

const KIND: Record<FilmFileKind, () => string> = { clip: m.brand_video_kind_clip, picture: m.brand_video_kind_picture, music: m.brand_video_kind_music }
export const kindName = (kind: FilmFileKind) => KIND[kind]()

/** What can move in this cut: the parts of the design system in it and its lines of text. */
export function targetsOf(cut: Cut, design: Design): { target: string; name: string }[] {
  const drawn = 'file' in cut.slide ? cut.slide.over : 'note' in cut.slide ? undefined : cut.slide
  if (!drawn) return []
  const html = 'html' in drawn ? drawn.html : design.layouts.some((l) => l.id === drawn.layout) ? layoutHtml(design, 'canvas', drawn.layout, drawn.slots) : ''
  const lines = [...html.matchAll(/class="([^"]*)"/g)].flatMap((c) => c[1]!.split(/\s+/)).filter((c) => design.type.some((t) => `t-${t.id}` === c))
  const parts = [...html.matchAll(/data-ds="([^"]+)"/g)].map((p) => p[1]!)
  return [...new Set([...lines.map((c) => `.${c}`), ...parts])].map((target) => ({ target, name: targetName(target, design) }))
}
export const targetName = (target: string, design: Design): string =>
  target.startsWith('.t-') ? (design.type.find((t) => `.t-${t.id}` === target)?.name ?? target) : (design.parts.find((p) => p.id === target)?.name ?? target)

/** Seconds and beats as people read them: at most two places, in their language's writing. */
export const amount = (n: number, locale: string) => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(n)

/** The film as a page of this browser; `only`: one cut at rest, for a small picture of it. */
export function filmPage(film: Film, view: DesignView, files: FilmFile[], only?: string): string {
  const at: FilmFileAt = (name) => {
    const file = files.find((f) => f.name === name)
    return file ? { kind: file.kind, url: fileUrl(file) } : null
  }
  const assets: AssetUrl = (name) => view.assets[name] ?? null
  return filmDocument({ film, design: view.design, style: view, fontCss: view.fontCss, assets, files: at, missing: (name) => m.brand_video_file_missing({ name }), ...(only ? { only } : {}) })
}
