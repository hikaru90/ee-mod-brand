import { DesignError } from '../design/types'
import { said } from '../said'
import { FILM_FPS, FILM_MAX_SECONDS, type Film, type Move, type SoundKit } from './types'

/** The film's one clock: beats → seconds, when each cut runs, and every sound that follows from what moves. */

export type PlacedCut = { id: string; start: number; end: number; index: number }
export type Cue = { sound: string; at: number; db: number; /** What it belongs to, for people reading the timeline. */ from: string; seconds?: number; /** Which of several, one after the other (0 = the first). */ step?: number; /** Where in the film it is set: a move of a cut, or a sound placed by hand (its number). */ of?: { cut: string; move: number } | { cue: number } }

export const beatSeconds = (film: Pick<Film, 'bpm'>) => 60 / film.bpm

/** Cuts begin on a frame, so a picture and its sound can't drift apart by rounding. */
const onFrame = (seconds: number) => Math.round(seconds * FILM_FPS) / FILM_FPS

export function placeCuts(film: Film): PlacedCut[] {
  let at = 0
  const placed = film.cuts.map((cut, index) => {
    const start = onFrame(at * beatSeconds(film))
    at += cut.beats
    return { id: cut.id, start, end: onFrame(at * beatSeconds(film)), index }
  })
  const total = placed.at(-1)!.end
  if (total > FILM_MAX_SECONDS) throw new DesignError('invalid', said('brand_film_too_long', { seconds: total.toFixed(1), most: FILM_MAX_SECONDS }))
  return placed
}
export const filmSeconds = (film: Film) => placeCuts(film).at(-1)!.end

/** `count`: how many elements the move finds in its picture (measured by the browser). */
export type CountOf = (cut: string, move: Move) => number

export function cuesOf(film: Film, kit: SoundKit, countOf: CountOf): Cue[] {
  const beat = beatSeconds(film)
  const known = new Set(kit.sounds.map((s) => s.id))
  const cues: Cue[] = film.cues.map((c, cue) => ({ sound: c.sound, at: c.at * beat, db: c.db, from: 'by hand', of: { cue } }))
  for (const placed of placeCuts(film)) {
    const cut = film.cuts[placed.index]!
    if (placed.index > 0 && cut.sound && kit.cut) cues.push({ sound: kit.cut, at: placed.start, db: 0, from: `cut to ${cut.id}` })
    for (const [index, move] of cut.moves.entries()) {
      const sound = move.sound === undefined ? kit.moves[move.kind] : move.sound
      if (!sound) continue
      const n = countOf(cut.id, move)
      // A move whose part is gone (another layout, a placeholder) makes no sound; `film_look` names it.
      if (n === 0) continue
      // Typing sounds once per letter; everything else once per thing that moves.
      const gap = move.kind === 'type' ? (move.for * beat) / n : move.stagger * beat
      for (let i = 0; i < n; i++) {
        const at = placed.start + move.at * beat + i * gap
        // What begins after the cut is over is neither seen nor heard, so a cut can be trimmed and made longer again.
        if (at >= placed.end) break
        cues.push({ sound, at, db: move.db, step: i, from: `${cut.id}: ${move.target} ${move.kind}`, of: { cut: cut.id, move: index }, ...(move.kind === 'wipe' || move.kind === 'draw' ? { seconds: Math.min(move.for * beat, placed.end - at) } : {}) })
      }
    }
  }
  for (const cue of cues) if (!known.has(cue.sound)) throw new DesignError('invalid', said('brand_film_no_sound', { id: cue.sound, known: [...known].join(', ') }))
  return cues.sort((a, b) => a.at - b.at || (a.sound < b.sound ? -1 : 1))
}

/** The sound the clips and the music bring along: which file, from where, when it is heard. */
export type Take = { file: string; group: 'voice' | 'music'; from: number; at: number; seconds: number; db: number; fadeIn: number; fadeOut: number }
export function takesOf(film: Film): Take[] {
  const beat = beatSeconds(film)
  const total = filmSeconds(film)
  const voices = placeCuts(film).flatMap((placed): Take[] => {
    const cut = film.cuts[placed.index]!
    if (!('file' in cut.slide) || cut.slide.db === null || !cut.sound) return []
    return [{ file: cut.slide.file, group: 'voice', from: cut.slide.from, at: placed.start, seconds: placed.end - placed.start, db: cut.slide.db, fadeIn: 0.01, fadeOut: 0.02 }]
  })
  const music = film.music.flatMap((m): Take[] => {
    const at = m.at * beat
    const seconds = Math.min(m.beats === undefined ? Infinity : m.beats * beat, total - at)
    return seconds > 0 ? [{ file: m.file, group: 'music', from: m.from, at, seconds, db: m.db, fadeIn: m.fadeIn, fadeOut: m.fadeOut }] : []
  })
  return [...voices, ...music]
}

/** What stage.ts needs to put this film's moves on its page. */
export const stageInput = (film: Film, unit: number) => ({
  cuts: placeCuts(film).map(({ id, start, end, index }) => {
    const cut = film.cuts[index]!
    return { id, start, end, moves: cut.moves, drift: 'file' in cut.slide ? cut.slide.drift : ('none' as const) }
  }),
  beat: beatSeconds(film),
  unit,
})
/** stage.ts' answer as the timeline asks for it. */
export const countIn = (film: Film, counts: Record<string, number>): CountOf => (cut, move) => counts[`${cut}/${film.cuts.find((c) => c.id === cut)!.moves.indexOf(move)}`] ?? 0
