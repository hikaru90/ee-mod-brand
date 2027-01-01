import type { Browser } from 'playwright'
import { BufferSource, Input, MP4, QTFF } from 'mediabunny'
import type { Locale } from 'eigen-sdk/official'
import sharp from 'sharp'
import type { DesignService } from '../design/service'
import { designFamilies } from '../design/document'
import type { PieceFiles } from '../design/render'
import { DesignError } from '../design/types'
import { materialFileName } from '../material/export'
import { said, saidOf, say } from '../said'
import type { SocialMediaService } from '../social/media'
import type { SocialNetwork, SocialPost } from '../social/types'
import type { SocialPostStore } from '../social/store'
import { filmDocument, type FilmFileAt } from './document'
import { briefOf, type Brief } from './brief'
import { editFilm, type FilmOp } from './edit'
import { cutList, filmPackage } from './package'
import { decodeSound } from './prepare'
import type { FilmPage, filmSheet, renderFilm, sketchFilm } from './render'
import { RATE, type Stereo } from './sound/dsp'
import { baseKitIn } from './sound/kit'
import { mixFilm, type SoundOf } from './sound/mix'
import { readWav, writeWav } from './sound/wav'
import { firstFilm } from './starter'
import type { FilmStore, KeptFilmFile } from './store'
import { countIn, cuesOf, filmSeconds, placeCuts } from './timeline'
import { FILM_ENGINE, FILM_FILE_MAX_SECONDS, filesOf, filmSchema, type Film, type FilmActor, type FilmFile, type FilmFileKind, type FilmInput, type FilmRender, type SoundKit, type StoredFilm } from './types'

/**
 * Brand › Video at work: films, the files they are cut from, looking at them, listening to them, finishing
 * them. The page's routes and the tools all go through here.
 */

export type FilmBlobs = { put(bytes: Uint8Array): Promise<{ sha256: string; size: number }>; get(sha256: string): Promise<Uint8Array>; remove(sha256: string): Promise<void> }
export type FilmDeps = {
  store: FilmStore
  blobs: () => Promise<{ blobs: FilmBlobs; maxUploadBytes: number }>
  design: DesignService
  fontCss: (families: string[], how: 'linked' | 'inline') => Promise<string>
  withBrowser: <T>(run: (browser: Browser) => Promise<T>) => Promise<T>
  engine: () => Promise<{ renderFilm: typeof renderFilm; filmSheet: typeof filmSheet; sketchFilm: typeof sketchFilm }>
  posts: SocialPostStore
  media: () => Promise<SocialMediaService>
  /** Open pages read again. */
  changed: () => Promise<void>
}

export type NewFile = { kind: FilmFileKind; name: string; source: string; bytes: Uint8Array | null; /** Its sound, when whoever sends it took it out already (a WAV). */ sound?: Uint8Array | null }
export type FilmReport = {
  seconds: number
  cuts: ReturnType<typeof cutList>
  sound: { loudness_lufs: number; peak_db: number; sounds: { at: number; sound: string; from: string; buried?: true }[] }
  /** What someone should look at before the film goes on. */
  notes: string[]
}

const PICTURE_SIDE = 2160
const invalid = (...args: Parameters<typeof said>) => new DesignError('invalid', said(...args))
const publicFile = ({ mime: _m, sha256: _s, soundSha256: _w, ...file }: KeptFilmFile): FilmFile => file

/** One film is finished at a time: each takes a browser and most of a processor. */
let line: Promise<unknown> = Promise.resolve()

export function createFilmService(deps: FilmDeps) {
  const { store } = deps

  async function required(filmId: string): Promise<StoredFilm> {
    const film = await store.get(filmId)
    if (!film) throw new DesignError('not_found', said('brand_film_gone', { id: filmId }))
    return film
  }

  /** What a film names has to be there: its layouts, the sounds of the kit, the files. */
  async function assertWhole(film: Film, locale: Locale): Promise<void> {
    const [at, { kit }, files] = await Promise.all([deps.design.required(locale), store.kit(), store.files()])
    placeCuts(film)
    const missing = filesOf(film).filter((name) => !files.some((f) => f.name === name))
    if (missing.length) throw invalid('brand_film_no_file', { names: missing.join(', '), known: files.map((f) => f.name).join(', ') || '–' })
    for (const m of film.music) if (!files.find((f) => f.name === m.file)?.hasSound) throw invalid('brand_film_file_silent', { name: m.file })
    for (const c of film.cuts) if ('file' in c.slide && files.find((f) => f.name === ('file' in c.slide ? c.slide.file : ''))?.kind === 'music') throw invalid('brand_film_file_no_picture', { name: c.slide.file })
    // Puts every layout and part together once; a move nobody finds is a note, a sound nobody knows is a refusal.
    filmDocument({ film, design: at.design, style: at.set, fontCss: '', assets: () => null, files: () => null, missing: () => '' })
    cuesOf(film, kit, () => 1)
  }

  async function save(before: StoredFilm, version: number, film: Film, actor: FilmActor, locale: Locale): Promise<StoredFilm> {
    await assertWhole(film, locale)
    const saved = await store.save(before.id, version, film, actor)
    await deps.changed()
    return saved
  }

  async function bytesOf(sha256: string): Promise<Uint8Array> {
    return (await deps.blobs()).blobs.get(sha256)
  }

  /** The film as a page for the headless browser, with the files it shows and the sounds it plays. */
  async function forBrowser(film: Film, browser: Browser, locale: Locale): Promise<{ page: FilmPage; soundOf: SoundOf; setId: string }> {
    const at = await deps.design.required(locale)
    const used = filesOf(film)
    const kept = (await store.files()).filter((f) => used.includes(f.name))
    const [fontCss, assets] = await Promise.all([deps.fontCss(designFamilies(at.set), 'inline'), deps.design.assetUrls('inline')])
    const files: PieceFiles = new Map()
    const sounds = new Map<string, Stereo>()
    for (const f of kept) {
      if (f.sha256 && f.mime) files.set(`/film/${f.name}`, { mime: f.mime, bytes: await bytesOf(f.sha256) })
      if (f.soundSha256) {
        const sound = readWav(await bytesOf(f.soundSha256))
        if (!sound) throw new Error(`the sound of the film file ${f.name} can't be read`)
        sounds.set(f.name, sound)
      }
    }
    const fileAt: FilmFileAt = (name) => {
      const f = kept.find((k) => k.name === name)
      return f ? { kind: f.kind, url: `/film/${name}` } : null
    }
    const html = filmDocument({ film, design: at.design, style: at.set, fontCss, assets, files: fileAt, missing: (name) => say(said('brand_film_file_missing', { name }), locale) })
    return { page: { film, html, files, browser }, soundOf: (name) => sounds.get(name) ?? null, setId: at.set.id }
  }

  /** Every cut a few times: at its beginning, while it moves, at rest. */
  function momentsOf(film: Film): { at: number; label: string }[] {
    const cuts = placeCuts(film)
    const parts = cuts.length <= 4 ? [0.12, 0.45, 0.94] : cuts.length <= 8 ? [0.3, 0.94] : [0.94]
    return cuts.slice(0, 24).flatMap((c) => parts.map((p) => ({ at: c.start + (c.end - c.start) * p, id: c.id }))).map(({ at, id }) => ({ at, label: `${at.toFixed(1)} s  ${id}` }))
  }

  async function look(filmId: string, input: { locale: Locale; at?: number[] }): Promise<{ film: StoredFilm; sheet: Uint8Array; report: FilmReport }> {
    const stored = await required(filmId)
    const { film } = stored
    const total = filmSeconds(film)
    const cutOf = (t: number) => placeCuts(film).findLast((c) => c.start <= t)?.id ?? ''
    const moments = input.at ? input.at.map((t) => Math.min(t, total - 0.02)).map((t) => ({ at: t, label: `${t.toFixed(1)} s  ${cutOf(t)}` })) : momentsOf(film)
    const { kit } = await store.kit()
    const engine = await deps.engine()
    const { sheet, counts, unplayable, soundOf } = await deps.withBrowser(async (browser) => {
      const ready = await forBrowser(film, browser, input.locale)
      return { ...(await engine.filmSheet(ready.page, moments)), soundOf: ready.soundOf }
    })
    const { report } = await mixFilm(film, kit, cuesOf(film, kit, countIn(film, counts)), soundOf)
    const t = (...args: Parameters<typeof said>) => say(said(...args), input.locale)
    const notes = [
      ...film.cuts.flatMap((c) => ('note' in c.slide ? [t('brand_film_note_open', { cut: c.id, note: c.slide.note })] : [])),
      ...film.cuts.flatMap((c) => c.moves.flatMap((m, i) => (counts[`${c.id}/${i}`] === 0 ? [t('brand_film_note_nothing', { cut: c.id, target: m.target })] : []))),
      ...report.short.map((s) => t('brand_film_note_short', { file: s.file, at: s.at.toFixed(1), missing: s.missing.toFixed(1) })),
      ...report.cues.filter((c) => c.buried).map((c) => t('brand_film_note_buried', { sound: c.sound, at: c.at.toFixed(2) })),
      ...unplayable.map((src) => t('brand_film_note_unplayable', { name: src.split('/').at(-1)! })),
    ]
    return {
      film: stored,
      sheet,
      report: {
        seconds: total,
        cuts: cutList(film),
        sound: { loudness_lufs: Number(report.lufs.toFixed(1)), peak_db: Number(report.peakDb.toFixed(1)), sounds: report.cues.map((c) => ({ at: Number(c.at.toFixed(2)), sound: c.sound, from: c.from, ...(c.buried ? { buried: true as const } : {}) })) },
        notes: [...new Set(notes)],
      },
    }
  }

  /** The text a video model works from, without drawing anything. */
  async function brief(filmId: string, locale: Locale): Promise<{ film: StoredFilm; brief: Brief }> {
    const [film, at] = await Promise.all([required(filmId), deps.design.required(locale)])
    return { film, brief: briefOf(film.film, at.design) }
  }

  /** Everything for the finished film as a ZIP. `h264`: false when this server's browser could only write VP9. */
  async function pack(filmId: string, locale: Locale): Promise<{ name: string; bytes: Uint8Array; h264: boolean }> {
    const [{ film }, { kit }, at, engine] = await Promise.all([required(filmId), store.kit(), deps.design.required(locale), deps.engine()])
    const drawn = line.then(() =>
      deps.withBrowser(async (browser) => {
        const ready = await forBrowser(film, browser, locale)
        return engine.sketchFilm({ ...ready.page, kit, soundOf: ready.soundOf })
      }),
    )
    line = drawn.catch(() => {})
    const sketch = await drawn
    return { name: fileName(film, 'zip'), bytes: filmPackage(film, at.design, sketch), h264: sketch.h264 }
  }

  /** The draft in Social this film became before, when it is still a draft of exactly that film. */
  async function draftOf(filmId: string): Promise<SocialPost | null> {
    for (const r of await store.renders([filmId])) {
      if (!r.postId) continue
      const post = await deps.posts.get(r.postId)
      if (post?.status === 'draft' && post.media.length === 1 && post.media[0]!.mime === 'video/mp4') return post
    }
    return null
  }

  async function finish(render: FilmRender, stored: StoredFilm, kit: SoundKit, input: { networks: SocialNetwork[]; actor: FilmActor; locale: Locale }): Promise<FilmRender> {
    try {
      await store.setRender(render.id, { status: 'drawing' })
      await deps.changed()
      const engine = await deps.engine()
      let told = 0
      const done = await deps.withBrowser(async (browser) => {
        const ready = await forBrowser(stored.film, browser, input.locale)
        return engine.renderFilm({
          ...ready.page,
          kit,
          soundOf: ready.soundOf,
          progress: (part) => {
            if (part - told < 0.05) return
            told = part
            void store.setRender(render.id, { progress: part }).then(() => deps.changed()).catch((err: unknown) => console.error('[brand] a film’s progress was not kept', err))
          },
        })
      })
      const file = { name: fileName(stored.film, 'mp4'), mime: 'video/mp4', bytes: done.video }
      const media = await deps.media()
      const before = await draftOf(stored.id)
      const post = before
        ? await media.replaceMedia(before.id, before.media[0]!.id, file)
        : await media.uploadPost(input.actor.kind === 'user' ? { kind: 'user', userId: input.actor.id } : { kind: 'agent', id: input.actor.id }, { title: stored.film.name, networks: input.networks }, [file])
      return await store.setRender(render.id, { status: 'done', progress: 1, postId: post.id })
    } catch (err) {
      console.error(`[brand] the film ${stored.id} could not be finished`, err)
      // A server whose browser writes no video never will: trying again is no advice there.
      const why = saidOf(err)
      const problem = why?.key === 'brand_ds_no_video' ? said('brand_film_no_video') : (why ?? said('brand_film_render_failed'))
      return await store.setRender(render.id, { status: 'failed', problem: say(problem, input.locale) })
    } finally {
      await deps.changed()
    }
  }

  /** Starts the finished film; `finished` settles when it is there (or failed: the render says why). */
  async function render(filmId: string, input: { networks: SocialNetwork[]; actor: FilmActor; locale: Locale }): Promise<{ render: FilmRender; finished: Promise<FilmRender> }> {
    const stored = await required(filmId)
    const running = (await store.renders([filmId])).find((r) => r.status === 'waiting' || r.status === 'drawing')
    if (running) throw invalid('brand_film_already_drawing')
    const [{ kit }, at] = await Promise.all([store.kit(), deps.design.required(input.locale)])
    await assertWhole(stored.film, input.locale)
    const job = await store.addRender({ filmId, version: stored.version, engine: FILM_ENGINE, kit, setId: at.set.id, by: input.actor.id })
    const finished = line.then(() => finish(job, stored, kit, input))
    line = finished.catch(() => {})
    await deps.changed()
    return { render: job, finished }
  }

  async function decode(bytes: Uint8Array): Promise<Uint8Array | null> {
    if (readWav(bytes)) return bytes
    const { openPiece } = await import('../design/render')
    return deps.withBrowser(async (browser) => {
      const { page } = await openPiece(browser, '<!doctype html><title>sound</title>', { width: 64, height: 64 })
      const sound = await page.evaluate(decodeSound, { data: Buffer.from(bytes).toString('base64'), rate: RATE })
      if (!sound) return null
      const channel = (b64: string) => {
        const raw = Buffer.from(b64, 'base64')
        return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength))
      }
      return writeWav({ l: channel(sound.l), r: channel(sound.r) })
    })
  }

  /** Puts a clip, picture or piece of music into the film library; the same name takes the old one's place in every film. */
  async function addFile(file: NewFile, by: string): Promise<FilmFile> {
    const { blobs, maxUploadBytes } = await deps.blobs()
    const mb = Math.round(maxUploadBytes / 1024 / 1024)
    if ((file.bytes?.byteLength ?? 0) + (file.sound?.byteLength ?? 0) > maxUploadBytes) throw invalid('brand_film_file_large', { mb })
    const facts = { mime: null as string | null, seconds: null as number | null, width: null as number | null, height: null as number | null }
    let picture: Uint8Array | null = null
    let sound: Uint8Array | null = null
    if (file.kind === 'music') {
      const given = file.sound ?? file.bytes
      sound = given ? await decode(given) : null
      if (!sound) throw invalid('brand_film_file_not_music')
    } else if (!file.bytes) throw invalid('brand_film_file_empty')
    else if (file.kind === 'picture') {
      const made = await sharp(file.bytes)
        .rotate()
        .resize({ width: PICTURE_SIDE, height: PICTURE_SIDE, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 90 })
        .toBuffer({ resolveWithObject: true })
        .catch(() => null)
      if (!made) throw invalid('brand_film_file_not_picture')
      picture = new Uint8Array(made.data)
      Object.assign(facts, { mime: 'image/webp', width: made.info.width, height: made.info.height })
    } else {
      const input = new Input({ source: new BufferSource(file.bytes), formats: [MP4, QTFF] })
      const track = await input.getPrimaryVideoTrack().catch(() => null)
      if (!track || track.codec !== 'avc') throw invalid('brand_film_file_not_clip')
      picture = file.bytes
      Object.assign(facts, { mime: 'video/mp4', width: track.displayWidth, height: track.displayHeight, seconds: await track.computeDuration() })
      if (file.sound) sound = await decode(file.sound)
      else if (file.sound === undefined && (await input.getPrimaryAudioTrack())) {
        sound = await decode(file.bytes)
        if (!sound) throw invalid('brand_film_file_sound_unread')
      }
    }
    const heard = sound ? readWav(sound) : null
    if (heard && facts.seconds === null) facts.seconds = heard.l.length / RATE
    if ((facts.seconds ?? 0) > FILM_FILE_MAX_SECONDS) throw invalid('brand_film_file_long', { minutes: FILM_FILE_MAX_SECONDS / 60 })
    const [kept, keptSound] = [picture ? await blobs.put(picture) : null, sound ? await blobs.put(sound) : null]
    const { file: added, before } = await store.putFile({ kind: file.kind, name: file.name, source: file.source, ...facts, sha256: kept?.sha256 ?? null, soundSha256: keptSound?.sha256 ?? null, size: (kept?.size ?? 0) + (keptSound?.size ?? 0) }, by)
    if (before) await letGo(before)
    await deps.changed()
    return publicFile(added)
  }

  /** The bytes go when nothing else uses them. */
  async function letGo(file: KeptFilmFile): Promise<void> {
    const { blobs } = await deps.blobs()
    for (const sha of new Set([file.sha256, file.soundSha256])) {
      if (sha && !(await store.fileUses(sha)) && !(await deps.posts.blobInUse(sha))) await blobs.remove(sha)
    }
  }

  async function removeFile(fileId: string): Promise<FilmFile> {
    const file = (await store.files()).find((f) => f.id === fileId)
    if (!file) throw new DesignError('not_found', said('brand_film_file_gone'))
    const using = (await store.list()).filter((f) => filesOf(f.film).includes(file.name))
    if (using.length) throw invalid('brand_film_file_used', { name: file.name, films: using.map((f) => f.film.name).join(', ') })
    await store.removeFile(fileId)
    await letGo(file)
    await deps.changed()
    return publicFile(file)
  }

  return {
    required,
    look,
    brief,
    pack,
    render,
    addFile,
    removeFile,
    list: () => store.list(),
    renders: (ids: string[]) => store.renders(ids),
    versions: (filmId: string) => store.versions(filmId),
    files: async () => (await store.files()).map(publicFile),
    /** The sound kit; the one every company starts with has its names in the reader's language. */
    kit: async (locale: Locale) => {
      const at = await store.kit()
      return at.own ? at : { ...at, kit: baseKitIn(locale) }
    },

    async create(input: { name: string; format: Film['format']; locale: Locale; actor: FilmActor } | { film: FilmInput; locale: Locale; actor: FilmActor }): Promise<StoredFilm> {
      const film =
        'film' in input
          ? filmSchema.parse(input.film)
          : firstFilm({ name: input.name, format: input.format, design: (await deps.design.required(input.locale)).design, seed: Math.floor(Math.random() * 2 ** 31), person: say(said('brand_film_first_note'), input.locale) })
      await assertWhole(film, input.locale)
      const made = await store.create(film, input.actor)
      await deps.changed()
      return made
    },
    async copy(filmId: string, name: string, actor: FilmActor): Promise<StoredFilm> {
      const made = await store.create({ ...(await required(filmId)).film, name }, actor)
      await deps.changed()
      return made
    },
    async edit(filmId: string, version: number, ops: FilmOp[], actor: FilmActor, locale: Locale): Promise<StoredFilm> {
      const before = await required(filmId)
      if (before.version !== version) throw invalid('brand_film_late', { version, now: before.version })
      return save(before, version, editFilm(before.film, ops), actor, locale)
    },
    /** An earlier version as the newest one, so taking a step back can itself be taken back. */
    async restore(filmId: string, version: number, actor: FilmActor, locale: Locale): Promise<StoredFilm> {
      const before = await required(filmId)
      const film = await store.at(filmId, version)
      if (!film) throw invalid('brand_film_no_version', { version })
      if (before.archivedAt) await store.archive(filmId, false)
      return save(before, before.version, film, actor, locale)
    },
    async putAway(filmId: string): Promise<StoredFilm> {
      const film = await store.archive(filmId, true)
      await deps.changed()
      return film
    },
    async saveKit(kit: SoundKit, by: string): Promise<SoundKit> {
      const ids = new Set(kit.sounds.map((s) => s.id))
      if (ids.size !== kit.sounds.length) throw invalid('brand_film_kit_twice')
      const lost = [...Object.values(kit.moves), kit.cut, kit.logo].filter((id): id is string => typeof id === 'string' && !ids.has(id))
      if (lost.length) throw invalid('brand_film_no_sound', { id: lost.join(', '), known: [...ids].join(', ') })
      // A film that plays a sound nobody has any more could not be opened: the sound stays until no film needs it.
      for (const { film } of await store.list()) {
        const used = [...film.cues.map((c) => c.sound), ...film.cuts.flatMap((c) => c.moves.flatMap((m) => m.sound ?? []))].find((id) => !ids.has(id))
        if (used) throw invalid('brand_film_kit_used', { sound: used, film: film.name })
      }
      const saved = await store.saveKit(kit, by)
      await deps.changed()
      return saved
    },
    /** A file's bytes for the page: the picture or clip, or its sound. */
    async read(fileId: string, what: 'picture' | 'sound'): Promise<{ mime: string; bytes: Uint8Array } | null> {
      const file = (await store.files()).find((f) => f.id === fileId)
      const sha = what === 'sound' ? file?.soundSha256 : file?.sha256
      if (!file || !sha) return null
      return { mime: what === 'sound' ? 'audio/wav' : file.mime!, bytes: await bytesOf(sha) }
    },
  }
}
export type FilmService = ReturnType<typeof createFilmService>

function fileName(film: Film, extension: string): string {
  return `${materialFileName(film.name, { id: film.format } as Parameters<typeof materialFileName>[1], '').replace(/\.$/, '')}.${extension}`
}
