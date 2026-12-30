import { RATE, stereo, type Stereo } from './dsp'

/** Sound as a file and back: 16 bit PCM at the engine's rate, the one form the film library keeps sound in. */
export function writeWav(sound: Stereo): Uint8Array {
  const n = sound.l.length
  const bytes = new Uint8Array(44 + n * 4)
  const view = new DataView(bytes.buffer)
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF')
  view.setUint32(4, 36 + n * 4, true)
  text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 2, true)
  view.setUint32(24, RATE, true)
  view.setUint32(28, RATE * 4, true)
  view.setUint16(32, 4, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, n * 4, true)
  const pcm = new Int16Array(bytes.buffer, 44)
  for (let i = 0; i < n; i++) {
    pcm[i * 2] = Math.round(Math.max(-1, Math.min(1, sound.l[i]!)) * 32767)
    pcm[i * 2 + 1] = Math.round(Math.max(-1, Math.min(1, sound.r[i]!)) * 32767)
  }
  return bytes
}

/** Null when it is not a 16 bit stereo WAV at the engine's rate. */
export function readWav(bytes: Uint8Array): Stereo | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const text = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4))
  if (bytes.length < 44 || text(0) !== 'RIFF' || text(8) !== 'WAVE') return null
  let at = 12
  let fits = false
  while (at + 8 <= bytes.length) {
    const id = text(at), size = view.getUint32(at + 4, true), body = at + 8
    if (id === 'fmt ' && body + 16 <= bytes.length) fits = view.getUint16(body, true) === 1 && view.getUint16(body + 2, true) === 2 && view.getUint32(body + 4, true) === RATE && view.getUint16(body + 14, true) === 16
    if (id === 'data') {
      if (!fits) return null
      const n = Math.floor(Math.min(size, bytes.length - body) / 4)
      const out = stereo(n)
      for (let i = 0; i < n; i++) {
        out.l[i] = view.getInt16(body + i * 4, true) / 32768
        out.r[i] = view.getInt16(body + i * 4 + 2, true) / 32768
      }
      return out
    }
    at = body + size + (size % 2)
  }
  return null
}

/** The loudest moment of each of `count` equal stretches: the picture of a sound. */
export function peaksOf(sound: Stereo, count: number): number[] {
  const step = sound.l.length / count
  return Array.from({ length: count }, (_, i) => {
    let top = 0
    for (let s = Math.floor(i * step); s < Math.min(sound.l.length, Math.floor((i + 1) * step)); s += 4) top = Math.max(top, Math.abs(sound.l[s]!), Math.abs(sound.r[s]!))
    return top
  })
}
