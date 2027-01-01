import { z } from 'zod'
import { DesignError, designIdSchema } from '../design/types'
import { said } from '../said'
import { beatSeconds, placeCuts } from './timeline'
import { bedSchema, cueSchema, cutSchema, filmSchema, moveSchema, musicSchema, pictureSchema, SCENE_MAX, type Cut, type Film, type Move } from './types'

/**
 * Cutting a film: small steps, each one the same for a person's click and for an assistant. They are pure:
 * a film and its steps in, the next film out, so a step can be shown at once and stored after.
 */

const id = designIdSchema
const place = z.number().int().min(0)
const film = filmSchema.shape
const cut = cutSchema.shape
const some = (v: object) => Object.keys(v).length > 1

export const filmOpSchema = z.discriminatedUnion('do', [
  z.object({ do: z.literal('film'), name: film.name.optional(), look: z.string().max(SCENE_MAX).optional(), format: film.format.optional(), bpm: film.bpm.optional(), seed: film.seed.optional(), lufs: z.number().min(-30).max(-9).optional() }).strict().refine(some, 'nothing to change'),
  z.object({ do: z.literal('add_cut'), cut: cutSchema, /** The cut it follows; null: first; left out: last. */ after: id.nullable().optional() }).strict(),
  z.object({ do: z.literal('remove_cut'), cut: id }).strict(),
  z.object({ do: z.literal('move_cut'), cut: id, after: id.nullable() }).strict(),
  z.object({ do: z.literal('split_cut'), cut: id, /** Beats after the cut begins. */ at: cut.beats, newId: id.optional() }).strict(),
  z.object({ do: z.literal('set_cut'), cut: id, beats: cut.beats.optional(), picture: pictureSchema.optional(), /** What the finished film shows here. */ scene: z.string().max(SCENE_MAX).optional(), sound: z.boolean().optional() }).strict(),
  z.object({ do: z.literal('set_words'), cut: id, words: z.record(id, z.string().max(600)) }).strict(),
  z.object({ do: z.literal('add_move'), cut: id, move: moveSchema }).strict(),
  z.object({ do: z.literal('set_move'), cut: id, move: place, to: moveSchema }).strict(),
  z.object({ do: z.literal('remove_move'), cut: id, move: place }).strict(),
  z.object({ do: z.literal('set_bed'), bed: bedSchema.nullable() }).strict(),
  z.object({ do: z.literal('add_music'), music: musicSchema }).strict(),
  z.object({ do: z.literal('set_music'), music: place, to: musicSchema }).strict(),
  z.object({ do: z.literal('remove_music'), music: place }).strict(),
  z.object({ do: z.literal('add_cue'), cue: cueSchema }).strict(),
  z.object({ do: z.literal('set_cue'), cue: place, to: cueSchema }).strict(),
  z.object({ do: z.literal('remove_cue'), cue: place }).strict(),
])
export type FilmOp = z.input<typeof filmOpSchema>

const refuse = (key: Parameters<typeof said>[0], params?: Record<string, string | number>): never => {
  throw new DesignError('invalid', said(key, params))
}

function cutAt(f: Film, cutId: string): number {
  const index = f.cuts.findIndex((c) => c.id === cutId)
  return index >= 0 ? index : refuse('brand_film_no_cut', { id: cutId, known: f.cuts.map((c) => c.id).join(', ') })
}
/** The index of a thing in a list, or the refusal that names how many there are. */
function at(list: unknown[], index: number): number {
  return index < list.length ? index : refuse('brand_film_no_place', { index, count: list.length })
}
const swap = <T,>(list: T[], index: number, to: T): T[] => list.map((x, i) => (i === index ? to : x))
const without = <T,>(list: T[], index: number): T[] => list.filter((_, i) => i !== index)
const insert = (cuts: Cut[], cut: Cut, after: string | null | undefined): Cut[] => {
  const index = after === undefined ? cuts.length : after === null ? 0 : cuts.findIndex((c) => c.id === after) + 1
  return [...cuts.slice(0, index), cut, ...cuts.slice(index)]
}

/** A name nobody in the film has yet: `scene`, `scene-2`, … */
export function freshId(f: Film, wish: string): string {
  const taken = new Set(f.cuts.map((c) => c.id))
  const stem = wish.replace(/-\d+$/, '').slice(0, 34)
  for (let n = 1; ; n++) {
    const name = n === 1 ? stem : `${stem}-${n}`
    if (!taken.has(name)) return name
  }
}

function split(f: Film, index: number, where: number, newId: string): Cut[] {
  const whole = f.cuts[index]!
  if (where >= whole.beats) refuse('brand_film_split_outside', { id: whole.id, beats: whole.beats })
  // The first half keeps every move: one that comes later still hides its part until then. The second half
  // starts with what has already moved at rest.
  const later = whole.moves.filter((m) => m.at >= where).map((m): Move => ({ ...m, at: m.at - where }))
  const slide = whole.slide
  return [
    { ...whole, beats: where },
    { ...whole, id: newId, beats: whole.beats - where, moves: later, slide: 'file' in slide ? { ...slide, from: slide.from + where * beatSeconds(f) } : slide },
  ]
}

function step(f: Film, op: z.infer<typeof filmOpSchema>): Film {
  switch (op.do) {
    case 'film': {
      const { do: _do, ...rest } = op
      return { ...f, ...rest }
    }
    case 'add_cut':
      if (f.cuts.some((c) => c.id === op.cut.id)) refuse('brand_film_cut_twice', { id: op.cut.id })
      if (op.after) cutAt(f, op.after)
      return { ...f, cuts: insert(f.cuts, op.cut, op.after) }
    case 'remove_cut':
      if (f.cuts.length === 1) refuse('brand_film_last_cut')
      return { ...f, cuts: without(f.cuts, cutAt(f, op.cut)) }
    case 'move_cut': {
      const index = cutAt(f, op.cut)
      if (op.after === op.cut) return f
      if (op.after) cutAt(f, op.after)
      return { ...f, cuts: insert(without(f.cuts, index), f.cuts[index]!, op.after) }
    }
    case 'split_cut': {
      const index = cutAt(f, op.cut)
      const newId = op.newId ?? freshId(f, op.cut)
      if (f.cuts.some((c) => c.id === newId)) refuse('brand_film_cut_twice', { id: newId })
      return { ...f, cuts: [...f.cuts.slice(0, index), ...split(f, index, op.at, newId), ...f.cuts.slice(index + 1)] }
    }
    case 'set_cut': {
      const index = cutAt(f, op.cut)
      const { beats, picture, sound } = op
      const whole = f.cuts[index]!
      // The finished clip takes a card's place: what the card said stays the cut's scene.
      const told = picture && 'file' in picture && 'note' in whole.slide && !whole.scene ? whole.slide.note : undefined
      const scene = op.scene ?? told
      return { ...f, cuts: swap(f.cuts, index, { ...whole, ...(scene === undefined ? {} : { scene }), ...(beats === undefined ? {} : { beats }), ...(picture === undefined ? {} : { slide: picture }), ...(sound === undefined ? {} : { sound }) }) }
    }
    case 'set_words': {
      const index = cutAt(f, op.cut)
      const whole = f.cuts[index]!
      const slide = whole.slide
      if ('layout' in slide) return { ...f, cuts: swap(f.cuts, index, { ...whole, slide: { ...slide, slots: { ...slide.slots, ...op.words } } }) }
      if ('file' in slide && slide.over && 'layout' in slide.over) return { ...f, cuts: swap(f.cuts, index, { ...whole, slide: { ...slide, over: { ...slide.over, slots: { ...slide.over.slots, ...op.words } } } }) }
      return refuse('brand_film_no_words', { id: op.cut })
    }
    case 'add_move':
    case 'set_move':
    case 'remove_move': {
      const index = cutAt(f, op.cut)
      const whole = f.cuts[index]!
      const moves = op.do === 'add_move' ? [...whole.moves, op.move] : op.do === 'set_move' ? swap(whole.moves, at(whole.moves, op.move), op.to) : without(whole.moves, at(whole.moves, op.move))
      return { ...f, cuts: swap(f.cuts, index, { ...whole, moves }) }
    }
    case 'set_bed':
      return { ...f, bed: op.bed }
    case 'add_music':
      return { ...f, music: [...f.music, op.music] }
    case 'set_music':
      return { ...f, music: swap(f.music, at(f.music, op.music), op.to) }
    case 'remove_music':
      return { ...f, music: without(f.music, at(f.music, op.music)) }
    case 'add_cue':
      return { ...f, cues: [...f.cues, op.cue] }
    case 'set_cue':
      return { ...f, cues: swap(f.cues, at(f.cues, op.cue), op.to) }
    case 'remove_cue':
      return { ...f, cues: without(f.cues, at(f.cues, op.cue)) }
  }
}

type Span = { id: string; from: number; to: number }
const spansOf = (f: Film): Span[] => {
  let at = 0
  return f.cuts.map((c) => ({ id: c.id, from: at, to: (at += c.beats) }))
}
/**
 * What is placed on the film's beats belongs to the cut it lies in: when cuts move, grow or go, it comes along.
 * It keeps its distance to the end of the cut that is nearer (a breath leads into the next picture), and never
 * leaves its cut. Null: its cut is gone.
 */
function carried(at: number, before: Span[], after: Span[]): number | null {
  const was = before.find((s) => at >= s.from && at < s.to)
  // Behind the film's end: it keeps its distance to that.
  if (!was) return Math.max(0, at - before.at(-1)!.to + after.at(-1)!.to)
  const now = after.find((s) => s.id === was.id)
  if (!now) return null
  const place = at - was.from <= was.to - at ? now.from + (at - was.from) : now.to - (was.to - at)
  return Math.min(Math.max(now.from, place), Math.max(now.from, now.to - 0.25))
}
function carry(before: Film, after: Film): Film {
  const [was, now] = [spansOf(before), spansOf(after)]
  return {
    ...after,
    cues: after.cues.flatMap((cue) => {
      const at = carried(cue.at, was, now)
      return at === null ? [] : [{ ...cue, at }]
    }),
    // Music goes on over the cuts: it only shifts, and what plays from the beginning stays there.
    music: after.music.map((m) => (m.at === 0 ? m : { ...m, at: carried(m.at, was, now) ?? Math.min(m.at, now.at(-1)!.to) })),
  }
}
/** The steps that change where cuts lie. Splitting one leaves everything where it is. */
const shifts = (op: z.infer<typeof filmOpSchema>) => op.do === 'add_cut' || op.do === 'remove_cut' || op.do === 'move_cut' || (op.do === 'set_cut' && op.beats !== undefined)

/** All steps or none: the first one that can't be done refuses the whole edit. */
export function editFilm(before: Film, ops: FilmOp[]): Film {
  const after = filmSchema.parse(ops.map((op) => filmOpSchema.parse(op)).reduce((f, op) => (shifts(op) ? carry(f, step(f, op)) : step(f, op)), before))
  placeCuts(after)
  return after
}
