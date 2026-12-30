import type { Cue, Take } from '../timeline'
import { beatSeconds, filmSeconds, takesOf } from '../timeline'
import type { Film, KitSound, SoundKit } from '../types'
import { db, limit, loudness, random, RATE, room, seedOf, stereo, type Stereo } from './dsp'
import { play } from './recipes'

/**
 * The finished sound of a film. Voices (the clips' own sound), effects and music, one room around them. The
 * music makes way for the effects and further for a voice, and the whole is brought to one loudness with its
 * peaks held under -1 dB, so every film of the company is equally loud wherever it is posted.
 *
 * The same code runs in the page (what someone hears while cutting) and on the server (the finished film). It
 * takes a second or so, so it stops for breath (`breathe`): the page keeps moving, the server keeps answering.
 */

/** A placed sound, and whether the music or a voice covers it. */
export type HeardCue = Cue & { buried: boolean }
export type SoundReport = { lufs: number; peakDb: number; seconds: number; cues: HeardCue[]; /** Clips or music that end before their stretch does. */ short: { file: string; at: number; missing: number }[] }
export type Stems = { voice: Stereo; effects: Stereo; music: Stereo }
export type Mixed = { mix: Stereo; stems: Stems; report: SoundReport }
/** The sound of a file of the film library, at the engine's rate. */
export type SoundOf = (file: string) => Stereo | null

const CEILING_DB = -1.2
const EFFECT_DUCK_DB = -5
const VOICE_DUCK_DB = -12

const breath = () => {
  let last = performance.now()
  return async () => {
    if (performance.now() - last < 12) return
    await new Promise<void>((go) => setTimeout(go))
    last = performance.now()
  }
}
/** How loud a stretch is (RMS). */
function level(s: Stereo, from: number, length: number): number {
  let sum = 0
  const end = Math.min(s.l.length, from + length)
  for (let i = Math.max(0, from); i < end; i++) sum += s.l[i]! * s.l[i]! + s.r[i]! * s.r[i]!
  return Math.sqrt(sum / Math.max(1, end - from) / 2)
}

/** Where in a sound its loudest tenth of a second begins, in seconds. */
function loudestTenth(sound: Float32Array): number {
  const tenth = RATE / 10
  let best = 0, most = 0
  for (let from = 0; from < sound.length; from += tenth) {
    let sum = 0
    for (let i = from; i < Math.min(sound.length, from + tenth); i += 4) sum += sound[i]! * sound[i]!
    if (sum > most) [best, most] = [from, sum]
  }
  return best / RATE
}

export async function mixFilm(film: Film, kit: SoundKit, cues: Cue[], soundOf: SoundOf): Promise<Mixed> {
  const breathe = breath()
  const seconds = filmSeconds(film)
  const n = Math.round(seconds * RATE)
  const effects = stereo(n), music = stereo(n), voice = stereo(n), send = stereo(n)
  const put = (sound: KitSound, at: number, gainDb: number, pan: number, seed: number, into: Stereo, length?: number): Float32Array => {
    const s = play({ sound, seed, ...(length === undefined ? {} : { seconds: length }) })
    const g = db(sound.db + gainDb)
    const left = Math.cos(((pan + 1) * Math.PI) / 4) * Math.SQRT2 * g, right = Math.sin(((pan + 1) * Math.PI) / 4) * Math.SQRT2 * g
    const from = Math.round(at * RATE)
    for (let i = Math.max(0, -from); i < s.length && from + i < n; i++) {
      into.l[from + i]! += s[i]! * left
      into.r[from + i]! += s[i]! * right
      send.l[from + i]! += s[i]! * left * sound.room
      send.r[from + i]! += s[i]! * right * sound.room
    }
    return s
  }
  /** When each sound is at its loudest: a breath swells, a knock begins with it. */
  const loudest: number[] = []
  const byId = new Map(kit.sounds.map((s) => [s.id, s]))
  for (const [i, cue] of cues.entries()) {
    const seed = seedOf(film.seed, cue.sound, i)
    const r = random(seed)
    // No two hits the same: a little left or right, a little louder or softer.
    const kitSound = byId.get(cue.sound)!
    const sound = kitSound.climb && kitSound.notes.length ? { ...kitSound, notes: [kitSound.notes[(cue.step ?? 0) % kitSound.notes.length]!] } : kitSound
    const s = put(sound, cue.at, cue.db + (r() - 0.5) * 1.6, (r() - 0.5) * 0.36, seed, effects, cue.seconds)
    loudest.push(cue.at + loudestTenth(s))
    await breathe()
  }

  const short: SoundReport['short'] = []
  for (const take of takesOf(film)) {
    const sound = soundOf(take.file)
    if (sound) lay(take, sound, take.group === 'voice' ? voice : music, n, short)
    await breathe()
  }

  if (film.bed) {
    const beat = beatSeconds(film)
    const piano = { id: 'bed-chord', name: '', use: '', recipe: 'chord', climb: false, bright: 0.25, room: 0.5, db: 0 } as const
    const bars = { id: 'bed-mallet', name: '', use: '', recipe: 'mallet', climb: false, bright: 0.15, room: 0.45, db: -5, seconds: 1.1 } as const
    let at = 0
    for (let c = 0; at * beat < seconds; c++) {
      const chord = film.bed.chords[c % film.bed.chords.length]!
      put({ ...piano, notes: chord.notes, seconds: Math.min(6, chord.beats * beat + 1.2) }, at * beat, film.bed.db, 0, seedOf(film.seed, 'chord', c), music)
      await breathe()
      const top = chord.notes.slice(1)
      let step = 0
      for (let eighth = 0; eighth < chord.beats * 2; eighth++) {
        if (!film.bed.pattern.includes(eighth % 8) || top.length === 0) continue
        const note = top[step++ % top.length]! + 12
        put({ ...bars, notes: [note] }, (at + eighth / 2) * beat, film.bed.db, step % 2 ? 0.35 : -0.35, seedOf(film.seed, 'bar', c, eighth), music)
        await breathe()
      }
      at += chord.beats
    }
  }

  // The music steps back while an effect sounds, further while someone speaks, and is gone by the last frame.
  const fall = Math.exp(-1 / (RATE * 0.01)), back = Math.exp(-1 / (RATE * 0.25)), linger = Math.exp(-1 / (RATE * 0.6)), end = Math.round(RATE * 1.2)
  const follow = (held: number, heard: number, slow: number) => (heard > held ? heard + (held - heard) * fall : heard + (held - heard) * slow)
  let struck = 0, spoken = 0
  for (let i = 0; i < n; i++) {
    struck = follow(struck, Math.max(Math.abs(effects.l[i]!), Math.abs(effects.r[i]!)), back)
    spoken = follow(spoken, Math.max(Math.abs(voice.l[i]!), Math.abs(voice.r[i]!)), linger)
    const g = db(Math.min(EFFECT_DUCK_DB * Math.min(1, struck / 0.08), VOICE_DUCK_DB * Math.min(1, spoken / 0.06))) * Math.min(1, (n - i) / end)
    music.l[i]! *= g
    music.r[i]! *= g
    if (i % 480_000 === 0) await breathe()
  }

  const space = room(send)
  await breathe()
  const sum = stereo(n)
  const out = Math.round(RATE * 0.25)
  for (let i = 0; i < n; i++) {
    const g = Math.min(1, (n - i) / out)
    for (const s of [voice, effects, music]) {
      s.l[i]! *= g
      s.r[i]! *= g
    }
    sum.l[i] = voice.l[i]! + effects.l[i]! + music.l[i]! + space.l[i]! * 0.9 * g
    sum.r[i] = voice.r[i]! + effects.r[i]! + music.r[i]! + space.r[i]! * 0.9 * g
  }
  const heard = cues.map((cue, i): HeardCue => {
    // Heard against what else sounds in its loudest tenth of a second.
    const from = Math.round(loudest[i]! * RATE), length = Math.round(RATE * 0.1)
    return { ...cue, buried: level(effects, from, length) < 0.7 * Math.hypot(level(music, from, length), level(voice, from, length)) }
  })
  await breathe()
  let mix: Stereo = sum
  let gain = 0
  const first = loudness(sum)
  if (first > -70) {
    // The limiter takes a little loudness away, so the level is found in a few rounds.
    gain = film.lufs - first
    for (let tries = 0; tries < 4; tries++) {
      const g = db(gain)
      mix = limit({ l: sum.l.map((v) => v * g), r: sum.r.map((v) => v * g) }, db(CEILING_DB))
      await breathe()
      const off = film.lufs - loudness(mix)
      await breathe()
      if (Math.abs(off) < 0.05) break
      if (tries < 3) gain += off
    }
  }
  const scale = (s: Stereo): Stereo => ({ l: s.l.map((v) => v * db(gain)), r: s.r.map((v) => v * db(gain)) })
  let peak = 0
  for (const c of [mix.l, mix.r]) for (const v of c) peak = Math.max(peak, Math.abs(v))
  const reached = loudness(mix)
  return {
    mix,
    stems: { voice: scale(voice), effects: scale(effects), music: scale(music) },
    report: { lufs: reached, peakDb: 20 * Math.log10(peak), seconds, cues: heard, short },
  }
}

/** A stretch of a recording into its group, faded at both ends. */
function lay(take: Take, sound: Stereo, into: Stereo, n: number, short: SoundReport['short']): void {
  const at = Math.round(take.at * RATE), from = Math.round(take.from * RATE)
  const length = Math.min(Math.round(take.seconds * RATE), sound.l.length - from)
  const missing = take.seconds - Math.max(0, length) / RATE
  if (missing > 0.05) short.push({ file: take.file, at: take.at, missing })
  const fadeIn = Math.max(1, take.fadeIn * RATE), fadeOut = Math.max(1, take.fadeOut * RATE)
  const g = db(take.db)
  for (let i = 0; i < length && at + i < n; i++) {
    const v = g * Math.min(1, i / fadeIn, (length - i) / fadeOut)
    into.l[at + i]! += sound.l[from + i]! * v
    into.r[at + i]! += sound.r[from + i]! * v
  }
}
