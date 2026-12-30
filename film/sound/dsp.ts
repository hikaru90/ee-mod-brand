/** Small signal tools the sound engine is made of. Pure numbers in, pure numbers out. */

export const RATE = 48_000
export type Stereo = { l: Float32Array; r: Float32Array }
export const stereo = (samples: number): Stereo => ({ l: new Float32Array(samples), r: new Float32Array(samples) })
export const db = (v: number) => 10 ** (v / 20)
export const hz = (semitonesFromA4: number) => 440 * 2 ** (semitonesFromA4 / 12)

/** mulberry32: the same seed gives the same noise on every machine. */
export function random(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export function seedOf(...parts: (string | number)[]): number {
  let h = 2166136261
  for (const c of parts.join('|')) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return h >>> 0
}

type Coefficients = { b0: number; b1: number; b2: number; a1: number; a2: number }
export function coefficients(kind: 'low' | 'high' | 'band', freq: number, q: number): Coefficients {
  const w = (2 * Math.PI * Math.min(freq, RATE * 0.45)) / RATE
  const alpha = Math.sin(w) / (2 * q)
  const cos = Math.cos(w)
  const a0 = 1 + alpha
  const [b0, b1, b2] = kind === 'low' ? [(1 - cos) / 2, 1 - cos, (1 - cos) / 2] : kind === 'high' ? [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2] : [alpha, 0, -alpha]
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: (-2 * cos) / a0, a2: (1 - alpha) / a0 }
}
/** A filter whose coefficients may move while it runs (a swipe's sweep). */
export function biquad(): (x: number, c: Coefficients) => number {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  return (x, c) => {
    const y = c.b0 * x + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2
    x2 = x1; x1 = x; y2 = y1; y1 = y
    return y
  }
}
export function filtered(input: Float32Array, c: Coefficients): Float32Array {
  const f = biquad()
  return input.map((x) => f(x, c))
}

/** A small, warm room (Freeverb's comb and all-pass network), so dry computed sounds stand somewhere. */
export function room(input: Stereo, size = 0.72, damp = 0.45): Stereo {
  const scale = RATE / 44_100
  const channel = (x: Float32Array, spread: number) => {
    const out = new Float32Array(x.length)
    for (const length of [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617]) {
      const buffer = new Float32Array(Math.round((length + spread) * scale))
      let at = 0, held = 0
      for (let i = 0; i < x.length; i++) {
        const y = buffer[at]!
        held = y * (1 - damp) + held * damp
        buffer[at] = x[i]! + held * size
        at = (at + 1) % buffer.length
        out[i]! += y / 8
      }
    }
    for (const length of [556, 441, 341, 225]) {
      const buffer = new Float32Array(Math.round((length + spread) * scale))
      let at = 0
      for (let i = 0; i < out.length; i++) {
        const y = buffer[at]!
        const v = out[i]!
        buffer[at] = v + y * 0.5
        out[i] = y - v
        at = (at + 1) % buffer.length
      }
    }
    return out
  }
  return { l: channel(input.l, 0), r: channel(input.r, 23) }
}

/** Integrated loudness (ITU-R BS.1770-4: K-weighting, 400 ms blocks, both gates), at 48 kHz. */
export function loudness(mix: Stereo): number {
  const shelf = { b0: 1.53512485958697, b1: -2.69169618940638, b2: 1.19839281085285, a1: -1.69065929318241, a2: 0.73248077421585 }
  const high = { b0: 1, b1: -2, b2: 1, a1: -1.99004745483398, a2: 0.99007225036621 }
  const k = [mix.l, mix.r].map((c) => filtered(filtered(c, shelf), high))
  const block = RATE * 0.4, hop = RATE * 0.1
  const power: number[] = []
  for (let s = 0; s + block <= mix.l.length; s += hop) {
    let sum = 0
    for (const c of k) for (let i = s; i < s + block; i++) sum += c[i]! * c[i]!
    power.push(sum / block)
  }
  const lufs = (p: number) => -0.691 + 10 * Math.log10(p)
  const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length
  const loud = power.filter((p) => p > 0 && lufs(p) > -70)
  if (loud.length === 0) return -Infinity
  const gate = lufs(mean(loud)) - 10
  return lufs(mean(loud.filter((p) => lufs(p) > gate)))
}

/** Holds peaks under `ceiling` by turning down 4 ms ahead of them: no clipping, no pumping. */
export function limit(mix: Stereo, ceiling: number): Stereo {
  const ahead = Math.round(RATE * 0.004)
  const n = mix.l.length
  const need = new Float32Array(n)
  for (let i = 0; i < n; i++) need[i] = Math.min(1, ceiling / Math.max(ceiling, Math.abs(mix.l[i]!), Math.abs(mix.r[i]!)))
  const held = new Float32Array(n)
  const queue: number[] = []
  let head = 0
  for (let i = 0, next = 0; i < n; i++) {
    for (; next < Math.min(n, i + ahead); next++) {
      while (queue.length > head && need[queue.at(-1)!]! >= need[next]!) queue.pop()
      queue.push(next)
    }
    while (queue[head]! < i) head++
    held[i] = need[queue[head]!]!
  }
  const release = Math.exp(-1 / (RATE * 0.08)), attack = Math.exp(-1 / (RATE * 0.0008))
  const out = stereo(n)
  let gain = 1
  for (let i = 0; i < n; i++) {
    const to = held[i]!
    gain = to + (gain - to) * (to < gain ? attack : release)
    const g = Math.min(gain, need[i]!)
    out.l[i] = mix.l[i]! * g
    out.r[i] = mix.r[i]! * g
  }
  return out
}
