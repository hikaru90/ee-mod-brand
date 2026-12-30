import type { Cue } from '../timeline'
import { beatSeconds, filmSeconds } from '../timeline'
import type { Film, KitSound, SoundKit } from '../types'
import { db, limit, loudness, random, RATE, room, seedOf, stereo, type Stereo } from './dsp'
import { play } from './recipes'

/**
 * The finished sound of a film. Three groups (music bed, effects, room), the bed makes way for the effects,
 * and the whole is brought to one loudness with its peaks held under -1 dB, so every film of the company is
 * equally loud wherever it is posted.
 */

export type SoundReport = { lufs: number; peakDb: number; seconds: number; cues: number }
const CEILING_DB = -1.2

export function mixFilm(film: Film, kit: SoundKit, cues: Cue[]): { mix: Stereo; bed: Stereo; effects: Stereo; report: SoundReport } {
  const seconds = filmSeconds(film)
  const n = Math.round(seconds * RATE)
  const effects = stereo(n), bed = stereo(n), send = stereo(n)
  const put = (sound: KitSound, at: number, gainDb: number, pan: number, seed: number, into: Stereo, length?: number) => {
    const s = play({ sound, seed, ...(length === undefined ? {} : { seconds: length }) })
    const g = db(sound.db + gainDb)
    const left = Math.cos(((pan + 1) * Math.PI) / 4) * Math.SQRT2 * g, right = Math.sin(((pan + 1) * Math.PI) / 4) * Math.SQRT2 * g
    const from = Math.round(at * RATE)
    for (let i = 0; i < s.length && from + i < n; i++) {
      if (from + i < 0) continue
      into.l[from + i]! += s[i]! * left
      into.r[from + i]! += s[i]! * right
      send.l[from + i]! += s[i]! * left * sound.room
      send.r[from + i]! += s[i]! * right * sound.room
    }
  }
  const byId = new Map(kit.sounds.map((s) => [s.id, s]))
  cues.forEach((cue, i) => {
    const seed = seedOf(film.seed, cue.sound, i)
    const r = random(seed)
    // No two hits the same: a little left or right, a little louder or softer.
    const kitSound = byId.get(cue.sound)!
    const sound = kitSound.climb && kitSound.notes.length ? { ...kitSound, notes: [kitSound.notes[(cue.step ?? 0) % kitSound.notes.length]!] } : kitSound
    put(sound, cue.at, cue.db + (r() - 0.5) * 1.6, (r() - 0.5) * 0.36, seed, effects, cue.seconds)
  })

  if (film.bed) {
    const beat = beatSeconds(film)
    const piano = { id: 'bed-chord', name: '', use: '', recipe: 'chord', climb: false, bright: 0.25, room: 0.5, db: 0 } as const
    const bars = { id: 'bed-mallet', name: '', use: '', recipe: 'mallet', climb: false, bright: 0.15, room: 0.45, db: -5, seconds: 1.1 } as const
    let at = 0
    for (let c = 0; at * beat < seconds; c++) {
      const chord = film.bed.chords[c % film.bed.chords.length]!
      put({ ...piano, notes: chord.notes, seconds: Math.min(6, chord.beats * beat + 1.2) }, at * beat, film.bed.db, 0, seedOf(film.seed, 'chord', c), bed)
      const top = chord.notes.slice(1)
      let step = 0
      for (let eighth = 0; eighth < chord.beats * 2; eighth++) {
        if (!film.bed.pattern.includes(eighth % 8) || top.length === 0) continue
        const note = top[step++ % top.length]! + 12
        put({ ...bars, notes: [note] }, (at + eighth / 2) * beat, film.bed.db, step % 2 ? 0.35 : -0.35, seedOf(film.seed, 'bar', c, eighth), bed)
      }
      at += chord.beats
    }
    // The bed steps back 5 dB while an effect sounds, and is gone by the last frame.
    const fall = Math.exp(-1 / (RATE * 0.01)), back = Math.exp(-1 / (RATE * 0.25)), end = Math.round(RATE * 1.2)
    let level = 0
    for (let i = 0; i < n; i++) {
      const heard = Math.max(Math.abs(effects.l[i]!), Math.abs(effects.r[i]!))
      level = heard > level ? heard + (level - heard) * fall : heard + (level - heard) * back
      const g = db(-5 * Math.min(1, level / 0.08)) * Math.min(1, (n - i) / end)
      bed.l[i]! *= g
      bed.r[i]! *= g
    }
  }

  const space = room(send)
  const sum = stereo(n)
  const out = Math.round(RATE * 0.25)
  for (let i = 0; i < n; i++) {
    const g = Math.min(1, (n - i) / out)
    sum.l[i] = (bed.l[i]! + effects.l[i]! + space.l[i]! * 0.9) * g
    sum.r[i] = (bed.r[i]! + effects.r[i]! + space.r[i]! * 0.9) * g
  }
  let mix: Stereo = sum
  let gain = 0
  if (loudness(sum) > -70) {
    // The limiter takes a little loudness away, so the level is found in a few rounds.
    gain = film.lufs - loudness(sum)
    for (let round = 0; round < 4; round++) {
      const g = db(gain)
      mix = limit({ l: sum.l.map((v) => v * g), r: sum.r.map((v) => v * g) }, db(CEILING_DB))
      gain += film.lufs - loudness(mix)
    }
  }
  let peak = 0
  for (const c of [mix.l, mix.r]) for (const v of c) peak = Math.max(peak, Math.abs(v))
  return { mix, bed, effects, report: { lufs: loudness(mix), peakDb: 20 * Math.log10(peak), seconds, cues: cues.length } }
}
