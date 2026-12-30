import { describe, expect, it } from 'vitest'
import { editFilm, type FilmOp } from './edit'
import { filmSchema, type Film } from './types'

const film = (over: Partial<Parameters<typeof filmSchema.parse>[0] & object> = {}): Film =>
  filmSchema.parse({
    version: 1,
    name: 'Test',
    format: 'portrait',
    bpm: 120,
    seed: 1,
    cuts: [
      { id: 'a', beats: 4, slide: { note: 'a' } },
      { id: 'b', beats: 8, slide: { layout: 'point', slots: { head: 'one', foot: 'two' } }, moves: [{ target: 'pill', kind: 'pop', at: 1 }, { target: 'link', kind: 'pop', at: 5 }] },
      { id: 'c', beats: 4, slide: { file: 'anna', from: 2 } },
    ],
    cues: [{ sound: 'breath', at: 3 }, { sound: 'done', at: 13 }],
    ...over,
  })
const order = (f: Film) => f.cuts.map((c) => c.id).join(' ')
const cues = (f: Film) => f.cues.map((c) => c.at)

describe('cutting a film', () => {
  it('leaves the film it was given alone', () => {
    const before = film()
    const copy = structuredClone(before)
    editFilm(before, [{ do: 'remove_cut', cut: 'a' }, { do: 'set_words', cut: 'b', words: { head: 'new' } }])
    expect(before).toEqual(copy)
  })

  it('puts a cut where it is told: after another, first, or last', () => {
    const cut = { id: 'n', beats: 2, slide: { note: 'n' } }
    expect(order(editFilm(film(), [{ do: 'add_cut', cut, after: 'a' }]))).toBe('a n b c')
    expect(order(editFilm(film(), [{ do: 'add_cut', cut, after: null }]))).toBe('n a b c')
    expect(order(editFilm(film(), [{ do: 'add_cut', cut }]))).toBe('a b c n')
    expect(order(editFilm(film(), [{ do: 'move_cut', cut: 'c', after: null }]))).toBe('c a b')
    expect(order(editFilm(film(), [{ do: 'move_cut', cut: 'a', after: 'b' }]))).toBe('b a c')
  })

  it('splits: the second half goes on where the first stopped', () => {
    const layout = editFilm(film(), [{ do: 'split_cut', cut: 'b', at: 3 }])
    expect(order(layout)).toBe('a b b-2 c')
    expect(layout.cuts.map((c) => c.beats)).toEqual([4, 3, 5, 4])
    expect(layout.cuts[2]!.moves.map((m) => [m.target, m.at])).toEqual([['link', 2]])
    expect(cues(layout)).toEqual([3, 13])
    // Two beats at 120 a minute are one second of the clip.
    const clip = editFilm(film(), [{ do: 'split_cut', cut: 'c', at: 2, newId: 'c2' }])
    expect(clip.cuts[3]!.slide).toMatchObject({ file: 'anna', from: 3 })
  })

  it('takes sounds placed by hand along with their cut', () => {
    // A breath a beat before the next picture stays a beat before it; what comes later shifts with its own cut.
    expect(cues(editFilm(film(), [{ do: 'set_cut', cut: 'a', beats: 6 }]))).toEqual([5, 15])
    expect(cues(editFilm(film(), [{ do: 'set_cut', cut: 'b', beats: 5 }]))).toEqual([3, 10])
    expect(cues(editFilm(film(), [{ do: 'move_cut', cut: 'c', after: null }]))).toEqual([7, 1])
    expect(cues(editFilm(film(), [{ do: 'remove_cut', cut: 'c' }]))).toEqual([3])
    expect(cues(editFilm(film(), [{ do: 'set_cut', cut: 'a', beats: 0.5 }]))[0]).toBeLessThan(0.5)
  })

  it('music from the beginning stays there, music that begins with a cut goes with it', () => {
    const f = film({ music: [{ file: 'song', at: 0 }, { file: 'song', at: 12 }] })
    expect(editFilm(f, [{ do: 'set_cut', cut: 'a', beats: 8 }]).music.map((m) => m.at)).toEqual([0, 16])
    expect(editFilm(f, [{ do: 'remove_cut', cut: 'c' }]).music).toHaveLength(2)
  })

  it('changes words of a layout, also of one that lies on a clip', () => {
    const f = editFilm(film(), [
      { do: 'set_words', cut: 'b', words: { head: 'new' } },
      { do: 'set_cut', cut: 'c', picture: { file: 'anna', over: { layout: 'point', slots: { head: 'x' } } } },
      { do: 'set_words', cut: 'c', words: { head: 'over' } },
    ])
    expect(f.cuts[1]!.slide).toMatchObject({ slots: { head: 'new', foot: 'two' } })
    expect(f.cuts[2]!.slide).toMatchObject({ over: { slots: { head: 'over' } } })
  })

  it.each<[string, FilmOp[], RegExp]>([
    ['a cut nobody has', [{ do: 'remove_cut', cut: 'x' }], /no cut called x/],
    ['the last cut', ['a', 'b', 'c'].map((cut) => ({ do: 'remove_cut', cut })), /at least one cut/],
    ['a name twice', [{ do: 'add_cut', cut: { id: 'a', beats: 1, slide: { note: 'n' } } }], /already has a cut/],
    ['a split behind the end', [{ do: 'split_cut', cut: 'a', at: 4 }], /can’t be split there/],
    ['a move that is not there', [{ do: 'remove_move', cut: 'b', move: 2 }], /there are 2/],
    ['words of a card', [{ do: 'set_words', cut: 'a', words: { head: 'x' } }], /no words/],
    ['a film over 90 seconds', [{ do: 'set_cut', cut: 'a', beats: 128 }, { do: 'set_cut', cut: 'b', beats: 128 }], /seconds is the most/],
  ])('refuses %s, and then nothing is changed', (_what, ops, message) => {
    expect(() => editFilm(film(), ops)).toThrow(message)
  })
})
