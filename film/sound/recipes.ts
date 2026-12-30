import type { KitSound } from '../types'
import { biquad, coefficients, filtered, hz, random, RATE } from './dsp'

/**
 * The instruments. Each is a small model of something you can hit, brush or strike, so the kit sounds like
 * objects on a desk rather than like a synthesizer. `variation` moves pitch and level a little per hit.
 */

type Hit = { sound: KitSound; seconds?: number; seed: number }
const samples = (seconds: number) => Math.max(1, Math.round(seconds * RATE))

/** Struck modes: partials [ratio, level, seconds to fade by 60 dB]. */
function modes(freq: number, partials: readonly (readonly [number, number, number])[], seconds: number, random01: () => number): Float32Array {
  const out = new Float32Array(samples(seconds))
  for (const [ratio, level, fade] of partials) {
    const f = freq * ratio
    if (f > RATE * 0.42) continue
    const phase = random01() * 0.3
    const w = (2 * Math.PI * f) / RATE
    const k = Math.log(1000) / (fade * RATE)
    for (let i = 0; i < out.length; i++) out[i]! += Math.sin(w * i + phase) * level * Math.exp(-k * i)
  }
  // The first millisecond fades in, the last ten fade out: no click that isn't meant.
  for (let i = 0; i < 48; i++) out[i]! *= i / 48
  const tail = Math.min(out.length, 480)
  for (let i = 0; i < tail; i++) out[out.length - 1 - i]! *= i / tail
  return out
}

function burst(seconds: number, fade: number, low: number, high: number, random01: () => number): Float32Array {
  const raw = new Float32Array(samples(seconds))
  const k = Math.log(1000) / (fade * RATE)
  for (let i = 0; i < raw.length; i++) raw[i] = (random01() * 2 - 1) * Math.exp(-k * i)
  return filtered(filtered(raw, coefficients('high', low, 0.7)), coefficients('low', high, 0.7))
}
const layer = (into: Float32Array, add: Float32Array, gain: number, at = 0) => {
  for (let i = 0; i < add.length && i + at < into.length; i++) into[i + at]! += add[i]! * gain
}

/** Marimba bar: tuned 1 : 3.9 : 9.2, the high ones gone at once, a soft felt knock in front. */
function mallet(note: number, bright: number, seconds: number, r: () => number): Float32Array {
  const f = hz(note)
  const long = Math.min(seconds, 0.9 + 260 / f)
  const out = modes(f, [[1, 1, long], [3.93, 0.22 + 0.3 * bright, long * 0.28], [9.24, 0.05 + 0.16 * bright, long * 0.1]], seconds, r)
  layer(out, burst(0.02, 0.012, 300, 1800 + 3500 * bright, r), 0.35)
  return out
}

export function play({ sound, seconds: asked, seed }: Hit): Float32Array {
  const r = random(seed)
  const { bright, notes } = sound
  const vary = 1 + (r() - 0.5) * 0.05
  switch (sound.recipe) {
    case 'tick': {
      // A fingernail on wood: a very short burst that rings two small modes.
      const out = modes((900 + 1500 * bright) * vary, [[1, 0.7, 0.045], [2.71, 0.35, 0.022]], 0.09, r)
      layer(out, burst(0.012, 0.006, 1500, 7000 + 6000 * bright, r), 0.8)
      return out
    }
    case 'key': {
      // A key goes down (plate, low) and comes back up (cap, quieter and brighter).
      const out = new Float32Array(samples(0.16))
      layer(out, modes(210 * vary, [[1, 0.55, 0.05], [2.3, 0.3, 0.03]], 0.1, r), 0.8)
      layer(out, burst(0.02, 0.01, 900, 4200 + 4000 * bright, r), 0.9)
      layer(out, burst(0.014, 0.006, 2200, 9000, r), 0.28, samples(0.055 + r() * 0.02))
      return out
    }
    case 'thud': {
      // Something soft set down on a table: a falling low note under a dull knock.
      const out = new Float32Array(samples(0.42))
      let phase = 0
      for (let i = 0; i < out.length; i++) {
        const t = i / RATE
        phase += (2 * Math.PI * (52 + 70 * Math.exp(-t * 38)) * vary) / RATE
        out[i] = Math.sin(phase) * Math.exp(-t * 13) * Math.min(1, i / 60)
      }
      layer(out, burst(0.05, 0.03, 90, 500 + 1500 * bright, r), 0.7)
      return out
    }
    case 'swipe': {
      // A felt marker drawn over paper: the pitch of the rubbing follows the hand, which starts fast and lands softly.
      const length = Math.max(0.08, asked ?? sound.seconds ?? 0.4)
      const out = new Float32Array(samples(length + 0.05))
      const band = biquad(), body = biquad()
      let grain = 0
      for (let i = 0; i < out.length; i++) {
        const t = Math.min(1, i / RATE / length)
        const speed = (1 - t) ** 1.6
        if (i % 96 === 0) grain = 0.75 + r() * 0.5
        const n = (r() * 2 - 1) * grain
        const f = 700 + (1700 + 3600 * bright) * (0.25 + 0.75 * speed)
        const envelope = Math.min(1, i / (RATE * 0.012)) * (0.12 + 0.88 * speed) * (t >= 1 ? Math.max(0, 1 - (i / RATE - length) / 0.05) : 1)
        out[i] = (band(n, coefficients('band', f, 1.1)) * 1.7 + body(n, coefficients('band', 340, 0.9)) * 0.5) * envelope
      }
      return out
    }
    case 'mallet': {
      const length = sound.seconds ?? 1.6
      const out = new Float32Array(samples(length + 0.08 * notes.length))
      // Several notes are a short run upwards, not a block.
      ;(notes.length ? notes : [0]).forEach((note, i) => layer(out, mallet(note, bright, length, r), 0.8, samples(i * 0.075)))
      return out
    }
    case 'glass': {
      const length = sound.seconds ?? 2.4
      const out = new Float32Array(samples(length + 0.1 * notes.length))
      ;(notes.length ? notes : [12]).forEach((note, i) =>
        layer(out, modes(hz(note), [[1, 0.8, length], [2.76, 0.3 * (0.4 + bright), length * 0.45], [5.4, 0.16 * bright, length * 0.2]], length, r), 0.6, samples(i * 0.09)),
      )
      return out
    }
    case 'chord': {
      // Felt piano: hammers a few milliseconds apart, strings slightly out of tune with each other.
      const length = sound.seconds ?? 3
      const out = new Float32Array(samples(length + 0.1))
      notes.forEach((note, i) => {
        const f = hz(note)
        const partials = Array.from({ length: 9 }, (_, n) => [(n + 1) * Math.sqrt(1 + 0.0004 * (n + 1) ** 2), Math.exp(-n * (1.15 - 0.6 * bright)), length / (1 + n * 0.55)] as const)
        const at = samples(i * 0.013)
        layer(out, modes(f * 0.9994, partials, length, r), 0.3, at)
        layer(out, modes(f * 1.0007, partials, length, r), 0.3, at)
        layer(out, burst(0.03, 0.02, 120, 900, r), 0.12, at)
      })
      return out
    }
    case 'rise': {
      // Air that opens towards the next picture and stops on it.
      const length = asked ?? sound.seconds ?? 1
      const out = new Float32Array(samples(length))
      const band = biquad()
      for (let i = 0; i < out.length; i++) {
        const t = i / out.length
        out[i] = band(r() * 2 - 1, coefficients('band', 300 + (1500 + 4500 * bright) * t * t, 1.4)) * t ** 2.4 * Math.min(1, (out.length - i) / 240) * 1.6
      }
      return out
    }
  }
}
