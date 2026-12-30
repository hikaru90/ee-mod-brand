import { describe, expect, it } from 'vitest'
import { newest, onDesk, queued } from './desk'
import type { FilmOp } from './edit'
import { filmSchema, type StoredFilm } from './types'

const stored = (version = 1, name = 'Film'): StoredFilm => ({
  id: 'f',
  version,
  film: filmSchema.parse({ version: 1, name, format: 'square', bpm: 100, seed: 1, cuts: [{ id: 'a', beats: 4, slide: { layout: 'l', slots: {} } }] }),
  createdBy: 'ana',
  createdByKind: 'user',
  createdAt: '',
  updatedAt: '',
  archivedAt: null,
})
const words = (text: string, slot = 'head'): FilmOp => ({ do: 'set_words', cut: 'a', words: { [slot]: text } })

describe('the cutting desk', () => {
  it('letters typed into one field are one step, and fields of one cut join', () => {
    expect([words('H'), words('He'), words('x', 'foot')].reduce<FilmOp[]>(queued, [])).toEqual([{ do: 'set_words', cut: 'a', words: { head: 'He', foot: 'x' } }])
  })
  it('two settings of a cut join without losing the first', () => {
    expect([{ do: 'set_cut', cut: 'a', beats: 5 } as const, { do: 'set_cut', cut: 'a', sound: false } as const].reduce<FilmOp[]>(queued, [])).toEqual([{ do: 'set_cut', cut: 'a', beats: 5, sound: false }])
  })
  it('steps that add something never join', () => {
    const cue: FilmOp = { do: 'add_cue', cue: { sound: 'done', at: 1 } }
    expect([cue, cue].reduce<FilmOp[]>(queued, [])).toHaveLength(2)
  })
  it('shows what is on its way and what waits, once', () => {
    const [one, two] = [{ do: 'set_cut', cut: 'a', beats: 5 } as const, { do: 'film', name: 'New' } as const]
    expect(onDesk(stored(1), { on: 1, ops: [one] }, [two])).toMatchObject({ name: 'New', cuts: [{ beats: 5 }] })
    // The page heard of the saved film before the answer came: the step is in it already.
    expect(onDesk(stored(2), { on: 1, ops: [one] }, [])).toEqual(stored(2).film)
  })
  it('the higher version of the same film wins, whichever came last', () => {
    expect(newest(stored(2), stored(3)).version).toBe(3)
    expect(newest(stored(4), stored(3)).version).toBe(4)
    expect(newest(stored(1), { ...stored(9), id: 'other' }).version).toBe(1)
  })
})
