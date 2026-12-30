import { FILM_FPS, FILM_MAX_SECONDS, type Film, type Move, type SoundKit } from './types'

/** The film's one clock: beats → seconds, when each cut runs, and every sound that follows from what moves. */

export type PlacedCut = { id: string; start: number; end: number; index: number }
export type Cue = { sound: string; at: number; db: number; /** What it belongs to, for people reading the timeline. */ from: string; seconds?: number; /** Which of several, one after the other (0 = the first). */ step?: number }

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
  if (total > FILM_MAX_SECONDS) throw new Error(`the film is ${total.toFixed(1)} s long; ${FILM_MAX_SECONDS} s is the most`)
  return placed
}
export const filmSeconds = (film: Film) => placeCuts(film).at(-1)!.end

/** `count`: how many elements the move finds in its picture (measured by the browser). */
export type CountOf = (cut: string, move: Move) => number

export function cuesOf(film: Film, kit: SoundKit, countOf: CountOf): Cue[] {
  const beat = beatSeconds(film)
  const known = new Set(kit.sounds.map((s) => s.id))
  const cues: Cue[] = film.cues.map((c) => ({ sound: c.sound, at: c.at * beat, db: c.db, from: 'by hand' }))
  for (const placed of placeCuts(film)) {
    const cut = film.cuts[placed.index]!
    if (placed.index > 0 && cut.sound && kit.cut) cues.push({ sound: kit.cut, at: placed.start, db: 0, from: `cut to ${cut.id}` })
    for (const move of cut.moves) {
      const sound = move.sound === undefined ? kit.moves[move.kind] : move.sound
      if (!sound) continue
      const n = countOf(cut.id, move)
      if (n === 0) throw new Error(`cut ${cut.id}: nothing called ${move.target} to ${move.kind}`)
      // Typing sounds once per letter; everything else once per thing that moves.
      const gap = move.kind === 'type' ? (move.for * beat) / n : move.stagger * beat
      for (let i = 0; i < n; i++) cues.push({ sound, at: placed.start + move.at * beat + i * gap, db: move.db, step: i, from: `${cut.id}: ${move.target} ${move.kind}`, ...(move.kind === 'wipe' || move.kind === 'draw' ? { seconds: move.for * beat } : {}) })
    }
  }
  for (const cue of cues) if (!known.has(cue.sound)) throw new Error(`no sound called ${cue.sound}; the kit has ${[...known].join(', ')}`)
  return cues.sort((a, b) => a.at - b.at || (a.sound < b.sound ? -1 : 1))
}
