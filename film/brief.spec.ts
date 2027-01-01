import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { testDesign } from '../design/fixture'
import { briefOf } from './brief'
import { editFilm } from './edit'
import { filmPackage } from './package'
import type { Sketch } from './render'
import { stereo } from './sound/dsp'
import { filmSchema, type Film } from './types'

const design = testDesign()
const part = design.parts[0]!
const film = (over: object = {}): Film =>
  filmSchema.parse({
    version: 1,
    name: 'Minutes',
    format: 'portrait',
    bpm: 120,
    seed: 1,
    look: 'Warm, filmed by hand',
    cuts: [
      { id: 'desk', beats: 6, slide: { note: 'A woman writes by hand' } },
      { id: 'mess', beats: 4, scene: 'Paper falls\n off the table!', slide: { html: '<p class="sheet">x</p>' }, moves: [{ target: '.sheet', kind: 'rise', at: 1 }, { target: part.id, kind: 'pop', at: 2 }, { target: '.t-head', kind: 'type', at: 0 }, { target: '.sheet', kind: 'leave', at: 9 }] },
      { id: 'point', beats: 4, slide: { html: '<p>y</p>' } },
      { id: 'done', beats: 4, scene: 'She smiles', slide: { file: 'smile' } },
    ],
    ...over,
  })

describe('what a video model is told', () => {
  it('makes the cuts that have a scene, keeps those that are drawn or finished', () => {
    const { shots, prompt, missing } = briefOf(film(), design)
    expect(shots.map((s) => [s.cut, s.state, s.start, s.end])).toEqual([['desk', 'make', 0, 3], ['mess', 'make', 3, 5], ['point', 'drawn', 5, 7], ['done', 'ready', 7, 9]])
    expect(missing).toEqual([])
    expect(prompt).toContain('9.0 s, 1080 × 1350 pixels, 4 shots')
    expect(prompt).toContain('Shot 1, 0.0 s to 3.0 s: A woman writes by hand.')
    expect(prompt).toContain('Look of the whole film: Warm, filmed by hand.')
    expect(prompt.match(/keep it exactly as it is/g)).toHaveLength(2)
    expect(shots.map((s) => s.prompt !== '')).toEqual([true, true, false, false])
  })

  it('tells the movement in seconds of the shot, without the words and without what never begins', () => {
    const mess = briefOf(film(), design).shots[1]!
    expect(mess.prompt).toContain(`Scene: Paper falls off the table! Movement in the sketch: at 0.5 s “sheet” rises into place; at 1.0 s “${part.name}” pops up.`)
    expect(mess.prompt).not.toMatch(/letter by letter|disappears/)
  })

  it('says what is still missing', () => {
    expect(briefOf(film({ look: ' ', cuts: [{ id: 'a', beats: 4, slide: { html: '<p>y</p>' } }] }), design).missing).toEqual(['scene', 'look'])
  })

  it('an older film without scenes and look still opens', () => {
    const { look: _look, ...old } = film()
    expect(filmSchema.parse({ ...old, cuts: old.cuts.map(({ scene: _scene, ...cut }) => cut) })).toMatchObject({ look: '', cuts: [{ scene: '' }, {}, {}, {}] })
  })

  it('a finished clip in a card’s place keeps what the card said; a scene already written stays', () => {
    const clip = { do: 'set_cut' as const, cut: 'desk', picture: { file: 'clip' } }
    expect(editFilm(film(), [clip]).cuts[0]!.scene).toBe('A woman writes by hand')
    expect(editFilm(film(), [{ do: 'set_cut', cut: 'desk', scene: 'Mine' }, clip]).cuts[0]!.scene).toBe('Mine')
    expect(editFilm(film(), [{ do: 'set_cut', cut: 'desk', picture: { html: '<p>z</p>' } }]).cuts[0]!.scene).toBe('')
  })

  it('the download has the whole film and a folder for every cut', () => {
    const f = film()
    const bytes = (n: number) => new Uint8Array([n])
    const sound = stereo(10)
    const sketch = { video: bytes(1), cuts: f.cuts.map((c, i) => ({ cut: c.id, video: bytes(10 + i), first: bytes(20 + i), last: bytes(30 + i) })), h264: true, mixed: { mix: sound, stems: { voice: sound, effects: sound, music: sound }, report: { cues: [], short: [], lufs: -14, peakDb: -1 } } } as unknown as Sketch
    const files = unzipSync(filmPackage(f, design, sketch))
    expect(Object.keys(files)).toEqual(expect.arrayContaining(['prompt.txt', 'rough-film.mp4', 'sound/all.wav', 'cut-list.csv', 'film.json', 'shots/01-desk/rough.mp4', 'shots/01-desk/start.jpg', 'shots/01-desk/end.jpg', 'shots/01-desk/prompt.txt', 'shots/04-done/rough.mp4']))
    expect(files).not.toHaveProperty(['shots/03-point/prompt.txt'])
    expect([...files['shots/02-mess/end.jpg']!]).toEqual([31])
    expect(strFromU8(files['prompt.txt']!)).toBe(`${briefOf(f, design).prompt}\n`)
    expect(strFromU8(files['cut-list.csv']!)).toContain('She smiles')
  })
})
