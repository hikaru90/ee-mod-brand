import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import type { ToolContext } from 'eigen-sdk/official'
import { bindTestHost, TestActivations, testBrainPrincipal, TestToolRegistry } from 'eigen-sdk/official/test-kernel'
import { testDesign } from '../design/fixture'
import { DesignError } from '../design/types'
import { said } from '../said'
import { createSocialMediaService } from '../social/media'
import { InMemorySocialPostStore } from '../social/store'
import { createFilmService } from './service'
import { RATE, stereo } from './sound/dsp'
import { writeWav } from './sound/wav'
import { InMemoryFilmStore } from './store'
import { createBrandFilmTools } from './tools'
import type { Film, FilmFile, FilmRender, SoundKit } from './types'

bindTestHost()

const ctx: ToolContext = { principal: testBrainPrincipal({ id: 'ana', roles: ['admin', 'member'] }, 'orchestrator'), requestId: 'r' }
type Changed = { filmId: string; version: number; name: string; film: Film }

async function wired() {
  const bytes = new Map<string, Uint8Array>()
  const blobs = {
    put: async (b: Uint8Array) => {
      const sha256 = createHash('sha256').update(b).digest('hex')
      bytes.set(sha256, b)
      return { sha256, size: b.length }
    },
    get: async (sha: string) => bytes.get(sha)!,
    remove: async (sha: string) => void bytes.delete(sha),
  }
  const posts = new InMemorySocialPostStore()
  const browser = vi.fn()
  const at = { set: { id: 'a', name: 'Our look', cssVars: {} }, design: testDesign(), own: true }
  const service = createFilmService({
    store: new InMemoryFilmStore(),
    blobs: async () => ({ blobs, maxUploadBytes: 1_000_000 }),
    design: { required: async () => at, assetUrls: async () => () => null } as never,
    fontCss: async () => '',
    withBrowser: browser as never,
    engine: vi.fn(),
    posts,
    media: async () => createSocialMediaService({ posts, blobs, maxUploadBytes: 1_000_000 }),
    changed: async () => {},
  })
  const activations = new TestActivations()
  await activations.set('brand', true)
  const registry = new TestToolRegistry({ activations })
  for (const d of createBrandFilmTools({ service: () => service })) registry.register(d)
  const run = <T>(name: string, input: unknown = {}) => registry.execute(name, input, ctx) as Promise<T>
  return { run, bytes, browser }
}
const tone = (hz: number) => {
  const s = stereo(RATE)
  for (let i = 0; i < RATE; i++) s.l[i] = s.r[i] = 0.2 * Math.sin((2 * Math.PI * hz * i) / RATE)
  return Buffer.from(writeWav(s)).toString('base64')
}

describe('brand film tools', () => {
  it('every member and assistant cuts films; the sound kit is for owners and admins', () => {
    for (const t of createBrandFilmTools()) expect(t.permission.roles, t.name).toEqual(t.name === 'brand.sound_save' ? ['admin'] : ['admin', 'member', 'agent'])
  })

  it('starts with someone real to film, and is cut step by step', async () => {
    const { run } = await wired()
    const made = await run<Changed>('brand.film_create', { name: 'First', format: 'story' })
    expect(made.film.cuts.map((c) => c.id)).toEqual(['person', 'point', 'end'])
    expect(made.film.cuts[0]!.slide).toHaveProperty('note')
    const cut = await run<Changed>('brand.film_edit', { filmId: made.filmId, version: 1, ops: [{ do: 'split_cut', cut: 'point', at: 3 }, { do: 'set_cut', cut: 'person', beats: 4 }] })
    expect([cut.version, cut.film.cuts.length, cut.film.cuts[0]!.beats]).toEqual([2, 4, 4])
    const back = await run<Changed>('brand.film_restore', { filmId: made.filmId, version: 1 })
    expect(back.version).toBe(3)
    expect(back.film).toEqual(made.film)
  })

  it('whoever is late is told, and nothing of the other’s work is lost', async () => {
    const { run } = await wired()
    const { filmId } = await run<Changed>('brand.film_create', { name: 'First' })
    const rename = (version: number, name: string) => run<Changed>('brand.film_edit', { filmId, version, ops: [{ do: 'film', name }] })
    await rename(1, 'Ana’s')
    await expect(rename(1, 'Ben’s')).rejects.toThrow()
    expect((await run<Changed>('brand.film_get', { filmId })).name).toBe('Ana’s')
  })

  it('takes all steps or none', async () => {
    const { run } = await wired()
    const { filmId } = await run<Changed>('brand.film_create', { name: 'First' })
    await expect(run('brand.film_edit', { filmId, version: 1, ops: [{ do: 'film', name: 'Other' }, { do: 'set_cut', cut: 'end', picture: { file: 'nobody', from: 0 } }] })).rejects.toThrow(/nobody/)
    await expect(run('brand.film_edit', { filmId, version: 1, ops: [{ do: 'add_cue', cue: { sound: 'no-such-sound', at: 1 } }] })).rejects.toThrow(/no-such-sound/)
    const now = await run<Changed>('brand.film_get', { filmId })
    expect([now.version, now.name]).toEqual([1, 'First'])
  })

  it('a film as the template of the next keeps timing, movement and sound', async () => {
    const { run } = await wired()
    const first = await run<Changed>('brand.film_create', { name: 'First' })
    const second = await run<Changed>('brand.film_create', { name: 'Second', from: first.filmId })
    expect(second.filmId).not.toBe(first.filmId)
    expect({ ...second.film, name: 'First' }).toEqual(first.film)
  })

  it('music: the same name swaps the recording, a used one stays, an unused one leaves with its bytes', async () => {
    const { run, bytes } = await wired()
    const add = (hz: number) => run<FilmFile>('brand.film_file_add', { kind: 'music', name: 'song', source: 'Ours', dataB64: tone(hz) })
    await add(220)
    const [before] = [...bytes.keys()]
    const song = await add(330)
    expect(song).toMatchObject({ name: 'song', hasSound: true, seconds: 1 })
    expect(song).not.toHaveProperty('sha256')
    expect(bytes.size).toBe(1)
    expect(bytes.has(before!)).toBe(false)
    const { filmId } = await run<Changed>('brand.film_create', { name: 'First' })
    const { version } = await run<Changed>('brand.film_edit', { filmId, version: 1, ops: [{ do: 'add_music', music: { file: 'song' } }] })
    await expect(run('brand.film_file_remove', { fileId: song.id })).rejects.toThrow(/First/)
    await run('brand.film_edit', { filmId, version, ops: [{ do: 'remove_music', music: 0 }] })
    await run('brand.film_file_remove', { fileId: song.id })
    expect(bytes.size).toBe(0)
  })

  it('the brief for a video model is there without drawing anything, and says what it still needs', async () => {
    const { run, browser } = await wired()
    const { filmId } = await run<Changed>('brand.film_create', { name: 'First' })
    const first = await run<{ prompt: string; shots: { cut: string; state: string }[]; notes: string[] }>('brand.film_brief', { filmId })
    expect(first.shots.map((s) => s.state)).toEqual(['make', 'drawn', 'drawn'])
    expect(first.notes).toHaveLength(1)
    await run('brand.film_edit', { filmId, version: 1, ops: [{ do: 'film', look: 'Warm light' }, { do: 'set_cut', cut: 'point', scene: 'Paper everywhere' }] })
    const then = await run<typeof first>('brand.film_brief', { filmId })
    expect(then.prompt).toContain('Paper everywhere')
    expect([then.shots[1]!.state, then.notes]).toEqual(['make', []])
    expect(browser).not.toHaveBeenCalled()
  })

  it('a film that cannot be finished says why, and only advises another try where one can help', async () => {
    const { run, browser } = await wired()
    const { filmId } = await run<Changed>('brand.film_create', { name: 'First' })
    const finish = async (err: Error) => {
      browser.mockRejectedValueOnce(err)
      return (await run<{ render: FilmRender }>('brand.film_render', { filmId, wait: true })).render
    }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await finish(new DesignError('unavailable', said('brand_ds_no_video')))).toMatchObject({ status: 'failed', problem: expect.stringMatching(/can’t write finished videos/) })
    expect(await finish(new Error('boom'))).toMatchObject({ status: 'failed', problem: expect.stringMatching(/Try again/) })
    vi.restoreAllMocks()
  })

  it('a sound a film needs cannot leave the kit; another can', async () => {
    const { run } = await wired()
    const kit = await run<SoundKit & { note?: string }>('brand.sound_get')
    expect(kit.note).toBeTruthy()
    await run('brand.film_create', { name: 'First' })
    await expect(run('brand.sound_save', { remove: ['breath'], cut: null })).rejects.toThrow(/First/)
    const saved = await run<SoundKit>('brand.sound_save', { sounds: [{ ...kit.sounds.find((s) => s.id === 'arrive')!, name: 'Ping' }] })
    expect(saved.sounds.find((s) => s.id === 'arrive')!.name).toBe('Ping')
    expect(saved.sounds).toHaveLength(kit.sounds.length)
    expect(await run<object>('brand.sound_get')).not.toHaveProperty('note')
  })
})
