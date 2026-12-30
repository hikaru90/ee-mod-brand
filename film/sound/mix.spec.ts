import { describe, expect, it } from 'vitest'
import { testDesign } from '../../design/fixture'
import { firstFilm } from '../starter'
import { cuesOf } from '../timeline'
import { filmSchema, type Film } from '../types'
import { RATE, stereo } from './dsp'
import { BASE_KIT } from './kit'
import { mixFilm, type SoundOf } from './mix'
import { peaksOf, readWav, writeWav } from './wav'

const film = (over: object = {}): Film =>
  filmSchema.parse({ version: 1, name: 'Test', format: 'portrait', bpm: 120, seed: 4, cuts: [{ id: 'a', beats: 8, slide: { note: 'a' } }], cues: [{ sound: 'arrive', at: 2 }], ...over })
const hear = (f: Film, soundOf: SoundOf = () => null) => mixFilm(f, BASE_KIT, cuesOf(f, BASE_KIT, () => 1), soundOf)
const tone = (seconds: number, loud: number) => {
  const s = stereo(Math.round(seconds * RATE))
  for (let i = 0; i < s.l.length; i++) s.l[i] = s.r[i] = loud * Math.sin((2 * Math.PI * 440 * i) / RATE)
  return s
}

describe('the sound of a film', () => {
  it('the same film sounds the same every time; another seed a little different', async () => {
    const [one, two, other] = [await hear(film()), await hear(film()), await hear(film({ seed: 5 }))]
    expect(one.mix.l).toEqual(two.mix.l)
    expect(one.mix.l).not.toEqual(other.mix.l)
  })

  it('every film is equally loud and never clips', async () => {
    const f = firstFilm({ name: 'First', format: 'portrait', design: testDesign(), seed: 7, person: 'someone' })
    const { report } = await hear(f)
    expect(report.lufs).toBeCloseTo(f.lufs, 0)
    expect(report.peakDb).toBeLessThanOrEqual(-1)
    // What a new film brings along can be heard over its own music.
    expect(report.cues.filter((c) => c.buried).map((c) => `${c.sound} ${c.at}`)).toEqual([])
  })

  it('says which sound a voice covers, and which clip ends too early', async () => {
    const f = film({ cuts: [{ id: 'a', beats: 8, slide: { file: 'anna', db: 0 } }], cues: [{ sound: 'arrive', at: 1, db: -30 }] })
    const { report } = await hear(f, () => tone(2.5, 0.5))
    expect(report.cues[0]!.buried).toBe(true)
    expect(report.short).toEqual([{ file: 'anna', at: 0, missing: expect.closeTo(1.5, 1) }])
  })

  it('music makes way for a voice', async () => {
    const f = film({ cuts: [{ id: 'quiet', beats: 8, slide: { note: 'a' } }, { id: 'anna', beats: 8, slide: { file: 'anna', db: 0 } }], cues: [], music: [{ file: 'song' }] })
    const { stems } = await hear(f, (file) => tone(10, file === 'song' ? 0.2 : 0.4))
    const at = peaksOf(stems.music, 8)
    expect(at[5]!).toBeLessThan(at[2]! * 0.4)
  })
})

describe('sound as a file', () => {
  it('comes back as it was written, and anything else is refused', () => {
    const s = tone(0.1, 0.5)
    const back = readWav(writeWav(s))!
    expect(back.l).toHaveLength(s.l.length)
    expect(Math.max(...back.l.map((v, i) => Math.abs(v - s.l[i]!)))).toBeLessThan(1e-4)
    expect(readWav(new Uint8Array(100))).toBeNull()
  })
})
