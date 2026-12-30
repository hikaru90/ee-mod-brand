import type { Design } from '../design/types'
import type { SocialFormatId } from '../social/types'
import { samplesOf } from '../design/expand'
import { filmSchema, moveSchema, type Film, type FilmInput, type Move } from './types'

/** The music a new film has until someone picks a piece: four soft chords, two bars each, in the key of the base sound kit. */
export const FIRST_BED: NonNullable<FilmInput['bed']> = {
  chords: [
    { beats: 4, notes: [-17, -10, -6, -1] },
    { beats: 4, notes: [-20, -13, -10, -5] },
    { beats: 4, notes: [-24, -17, -8, -1] },
    { beats: 4, notes: [-22, -15, -10, -5] },
  ],
  pattern: [0, 3, 6],
  db: -19,
}

/** A marker or a line through words: a painted background on plain text, no box of its own. It is drawn along the words. */
function runsAlongWords(design: Design, partId: string): boolean {
  const name = /^<span class="([\w-]+)">\{\{\w[\w-]*\}\}<\/span>$/.exec(design.parts.find((p) => p.id === partId)?.html.trim() ?? '')?.[1]
  const rule = name && [...design.css.matchAll(/([^{}]*)\{([^}]*)\}/g)].find((r) => r[1]!.split(',').some((selector) => selector.trim() === `.${name}`))?.[2]
  return !!rule && /background[^;]*gradient\(/.test(rule) && !/display\s*:/.test(rule)
}

/** What moves in a layout until someone decides: its first words come to rest, then its parts arrive one by one. */
export function movesFor(design: Design, layoutId: string): Move[] {
  const html = design.layouts.find((l) => l.id === layoutId)?.html ?? ''
  const parts = [...new Set([...html.matchAll(/\{\{>\s*([a-z][a-z0-9-]*)/g)].map((m) => m[1]!))].filter((id) => !design.parts.find((p) => p.id === id)?.required)
  const first = /class="[^"]*\b(t-[a-z0-9-]+)/.exec(html)?.[1]
  return [
    ...(first ? [{ target: `.${first}`, nth: 1, kind: 'rise' as const, at: 0, for: 1 }] : []),
    ...parts.slice(0, 3).map((target, i) => ({ target, nth: 1, kind: runsAlongWords(design, target) ? ('wipe' as const) : ('pop' as const), at: 1 + i, for: 0.6 })),
  ].map((move) => moveSchema.parse(move))
}

/** A film to begin with: someone real first, then the point, then the end, each still open to be filled. */
export function firstFilm(input: { name: string; format: SocialFormatId; design: Design; seed: number; person: string }): Film {
  const layouts = input.design.layouts.filter((l) => l.channel === 'canvas')
  const at = (index: number) => layouts[Math.min(index, layouts.length - 1)]
  const moves = (index: number) => (at(index) ? movesFor(input.design, at(index)!.id) : [])
  const picture = (index: number) => {
    const layout = at(index)
    return layout ? { layout: layout.id, slots: samplesOf(layout) } : { note: input.person }
  }
  return filmSchema.parse({
    version: 1,
    name: input.name,
    format: input.format,
    bpm: 100,
    seed: input.seed,
    cuts: [
      { id: 'person', beats: 6, slide: { note: input.person } },
      { id: 'point', beats: 8, slide: picture(0), moves: moves(0) },
      { id: 'end', beats: 6, slide: picture(layouts.length - 1), moves: moves(layouts.length - 1) },
    ],
    bed: FIRST_BED,
    cues: [
      { sound: 'breath', at: 4.5 },
      { sound: 'breath', at: 12.5 },
      { sound: 'done', at: 16 },
    ],
  } satisfies FilmInput)
}
