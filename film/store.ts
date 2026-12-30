import { randomUUID } from 'node:crypto'
import { and, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm'
import { brandDb, type BrandDb } from '../context'
import { DesignError } from '../design/types'
import { said } from '../said'
import { brandFilmFiles, brandFilmRenders, brandFilms, brandFilmVersions, brandSoundKits } from '../schema'
import { BASE_KIT } from './sound/kit'
import { filmSchema, soundKitSchema, type Film, type FilmActor, type FilmFile, type FilmFileKind, type FilmRender, type SoundKit, type StoredFilm } from './types'

/**
 * Films, their versions, their renders, the film library and the sound kit (migration 0005). Changing a film
 * names the version it was read at: whoever is late is told, and nothing of the other's work is lost.
 */

export type NewFilmFile = { kind: FilmFileKind; name: string; source: string; mime: string | null; sha256: string | null; soundSha256: string | null; seconds: number | null; width: number | null; height: number | null; size: number }
/** A file with where its bytes are. */
export type KeptFilmFile = FilmFile & { mime: string | null; sha256: string | null; soundSha256: string | null }
export type NewRender = { filmId: string; version: number; engine: number; kit: SoundKit; setId: string; by: string }
export type FilmVersion = { version: number; by: string; at: string }

export type FilmStore = {
  /** Newest change first; put-away films only when asked for. */
  list(putAway?: boolean): Promise<StoredFilm[]>
  get(filmId: string): Promise<StoredFilm | null>
  create(film: Film, actor: FilmActor): Promise<StoredFilm>
  /** Refused when the film is no longer at `version`. */
  save(filmId: string, version: number, film: Film, actor: FilmActor): Promise<StoredFilm>
  versions(filmId: string): Promise<FilmVersion[]>
  at(filmId: string, version: number): Promise<Film | null>
  /** Puts a film away, or brings it back. */
  archive(filmId: string, away: boolean): Promise<StoredFilm>
  renders(filmIds: string[]): Promise<FilmRender[]>
  addRender(render: NewRender): Promise<FilmRender>
  setRender(renderId: string, change: Partial<Pick<FilmRender, 'status' | 'progress' | 'postId' | 'problem'>>): Promise<FilmRender>
  /** Renders nobody finished, because the server stopped in between. */
  giveUpRenders(problem: string): Promise<void>
  files(): Promise<KeptFilmFile[]>
  /** The same name takes the old file's place; returns that one too. */
  putFile(file: NewFilmFile, by: string): Promise<{ file: KeptFilmFile; before: KeptFilmFile | null }>
  removeFile(fileId: string): Promise<void>
  fileUses(sha256: string): Promise<boolean>
  kit(): Promise<{ kit: SoundKit; own: boolean }>
  saveKit(kit: SoundKit, by: string): Promise<SoundKit>
}

const gone = (filmId: string) => new DesignError('not_found', said('brand_film_gone', { id: filmId }))
const late = (version: number, now: number) => new DesignError('invalid', said('brand_film_late', { version, now }))
/** How many renders of a film are shown. */
const RENDERS_SHOWN = 5

export class InMemoryFilmStore implements FilmStore {
  private rows = new Map<string, StoredFilm>()
  private history = new Map<string, (FilmVersion & { film: Film })[]>()
  private jobs: FilmRender[] = []
  private library: KeptFilmFile[] = []
  private sounds: SoundKit | null = null
  private now = () => new Date().toISOString()
  private row(filmId: string): StoredFilm {
    const row = this.rows.get(filmId)
    if (!row) throw gone(filmId)
    return row
  }
  async list(putAway = false) {
    return [...this.rows.values()].filter((f) => (f.archivedAt !== null) === putAway).reverse()
  }
  async get(filmId: string) {
    return this.rows.get(filmId) ?? null
  }
  async create(film: Film, actor: FilmActor) {
    const at = this.now()
    const row: StoredFilm = { id: randomUUID(), version: 1, film, createdBy: actor.id, createdByKind: actor.kind, createdAt: at, updatedAt: at, archivedAt: null }
    this.rows.set(row.id, row)
    this.history.set(row.id, [{ version: 1, film, by: actor.id, at }])
    return row
  }
  async save(filmId: string, version: number, film: Film, actor: FilmActor) {
    const row = this.row(filmId)
    if (row.version !== version) throw late(version, row.version)
    const next = { ...row, film, version: version + 1, updatedAt: this.now() }
    this.rows.set(filmId, next)
    this.history.get(filmId)!.unshift({ version: next.version, film, by: actor.id, at: next.updatedAt })
    return next
  }
  async versions(filmId: string) {
    return (this.history.get(filmId) ?? []).map(({ version, by, at }) => ({ version, by, at }))
  }
  async at(filmId: string, version: number) {
    return this.history.get(filmId)?.find((v) => v.version === version)?.film ?? null
  }
  async archive(filmId: string, away: boolean) {
    const next = { ...this.row(filmId), archivedAt: away ? this.now() : null }
    this.rows.set(filmId, next)
    return next
  }
  async renders(filmIds: string[]) {
    return filmIds.flatMap((id) => this.jobs.filter((r) => r.filmId === id).slice(0, RENDERS_SHOWN))
  }
  async addRender(r: NewRender) {
    const render: FilmRender = { id: randomUUID(), filmId: r.filmId, version: r.version, status: 'waiting', progress: 0, engine: r.engine, postId: null, problem: null, createdAt: this.now(), finishedAt: null }
    this.jobs.unshift(render)
    return render
  }
  async setRender(renderId: string, change: Parameters<FilmStore['setRender']>[1]) {
    const index = this.jobs.findIndex((r) => r.id === renderId)
    const ended = change.status === 'done' || change.status === 'failed'
    this.jobs[index] = { ...this.jobs[index]!, ...change, ...(ended ? { finishedAt: this.now() } : {}) }
    return this.jobs[index]!
  }
  async giveUpRenders(problem: string) {
    this.jobs = this.jobs.map((r) => (r.status === 'waiting' || r.status === 'drawing' ? { ...r, status: 'failed', problem } : r))
  }
  async files() {
    return this.library
  }
  async putFile(file: NewFilmFile) {
    const before = this.library.find((f) => f.name === file.name) ?? null
    const kept: KeptFilmFile = { ...file, id: before?.id ?? randomUUID(), hasSound: file.soundSha256 !== null, createdAt: this.now() }
    this.library = [...this.library.filter((f) => f.name !== file.name), kept]
    return { file: kept, before }
  }
  async removeFile(fileId: string) {
    this.library = this.library.filter((f) => f.id !== fileId)
  }
  async fileUses(sha256: string) {
    return this.library.some((f) => f.sha256 === sha256 || f.soundSha256 === sha256)
  }
  async kit() {
    return { kit: this.sounds ?? BASE_KIT, own: this.sounds !== null }
  }
  async saveKit(kit: SoundKit) {
    this.sounds = kit
    return kit
  }
}

type FilmRow = typeof brandFilms.$inferSelect
type RenderRow = typeof brandFilmRenders.$inferSelect
type FileRow = typeof brandFilmFiles.$inferSelect

const filmOf = (r: FilmRow): StoredFilm => ({
  id: r.id,
  version: r.version,
  // Read through the schema: what a later version added gets its default in an older film.
  film: filmSchema.parse(r.film),
  createdBy: r.createdBy,
  createdByKind: r.createdByKind,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
  archivedAt: r.archivedAt?.toISOString() ?? null,
})
const renderOf = (r: RenderRow): FilmRender => ({ id: r.id, filmId: r.filmId, version: r.version, status: r.status, progress: r.progress, engine: r.engine, postId: r.postId, problem: r.problem, createdAt: r.createdAt.toISOString(), finishedAt: r.finishedAt?.toISOString() ?? null })
const fileOf = (r: FileRow): KeptFilmFile => ({ id: r.id, kind: r.kind, name: r.name, source: r.source, mime: r.mime, sha256: r.sha256, soundSha256: r.soundSha256, seconds: r.seconds, width: r.width, height: r.height, hasSound: r.soundSha256 !== null, size: r.size, createdAt: r.createdAt.toISOString() })

export class DbFilmStore implements FilmStore {
  constructor(private readonly db: () => BrandDb) {}

  async list(putAway = false) {
    const rows = await this.db()
      .select()
      .from(brandFilms)
      .where(putAway ? sql`${brandFilms.archivedAt} is not null` : isNull(brandFilms.archivedAt))
      .orderBy(desc(brandFilms.updatedAt))
    return rows.map(filmOf)
  }
  async get(filmId: string) {
    const [row] = await this.db().select().from(brandFilms).where(eq(brandFilms.id, filmId))
    return row ? filmOf(row) : null
  }
  async create(film: Film, actor: FilmActor) {
    return this.db().transaction(async (tx) => {
      const [row] = await tx.insert(brandFilms).values({ film, createdBy: actor.id, createdByKind: actor.kind }).returning()
      await tx.insert(brandFilmVersions).values({ filmId: row!.id, version: 1, film, by: actor.id })
      return filmOf(row!)
    })
  }
  async save(filmId: string, version: number, film: Film, actor: FilmActor) {
    return this.db().transaction(async (tx) => {
      const [row] = await tx
        .update(brandFilms)
        .set({ film, version: version + 1, updatedAt: sql`now()` })
        .where(and(eq(brandFilms.id, filmId), eq(brandFilms.version, version)))
        .returning()
      if (!row) {
        const [now] = await tx.select({ version: brandFilms.version }).from(brandFilms).where(eq(brandFilms.id, filmId))
        throw now ? late(version, now.version) : gone(filmId)
      }
      await tx.insert(brandFilmVersions).values({ filmId, version: row.version, film, by: actor.id })
      return filmOf(row)
    })
  }
  async versions(filmId: string) {
    const rows = await this.db().select({ version: brandFilmVersions.version, by: brandFilmVersions.by, at: brandFilmVersions.at }).from(brandFilmVersions).where(eq(brandFilmVersions.filmId, filmId)).orderBy(desc(brandFilmVersions.version)).limit(100)
    return rows.map((r) => ({ ...r, at: r.at.toISOString() }))
  }
  async at(filmId: string, version: number) {
    const [row] = await this.db().select({ film: brandFilmVersions.film }).from(brandFilmVersions).where(and(eq(brandFilmVersions.filmId, filmId), eq(brandFilmVersions.version, version)))
    return row ? filmSchema.parse(row.film) : null
  }
  async archive(filmId: string, away: boolean) {
    const [row] = await this.db().update(brandFilms).set({ archivedAt: away ? sql`now()` : null, updatedAt: sql`now()` }).where(eq(brandFilms.id, filmId)).returning()
    if (!row) throw gone(filmId)
    return filmOf(row)
  }
  async renders(filmIds: string[]) {
    if (filmIds.length === 0) return []
    const rows = await this.db().select().from(brandFilmRenders).where(inArray(brandFilmRenders.filmId, filmIds)).orderBy(desc(brandFilmRenders.createdAt))
    const seen = new Map<string, number>()
    return rows
      .filter((r) => {
        const n = (seen.get(r.filmId) ?? 0) + 1
        seen.set(r.filmId, n)
        return n <= RENDERS_SHOWN
      })
      .map(renderOf)
  }
  async addRender(r: NewRender) {
    const [row] = await this.db().insert(brandFilmRenders).values({ filmId: r.filmId, version: r.version, engine: r.engine, kit: r.kit, setId: r.setId, createdBy: r.by }).returning()
    return renderOf(row!)
  }
  async setRender(renderId: string, change: Parameters<FilmStore['setRender']>[1]) {
    const ended = change.status === 'done' || change.status === 'failed'
    const [row] = await this.db().update(brandFilmRenders).set({ ...change, ...(ended ? { finishedAt: sql`now()` } : {}) }).where(eq(brandFilmRenders.id, renderId)).returning()
    if (!row) throw new Error(`brand film render ${renderId} is gone`)
    return renderOf(row)
  }
  async giveUpRenders(problem: string) {
    await this.db().update(brandFilmRenders).set({ status: 'failed', problem, finishedAt: sql`now()` }).where(inArray(brandFilmRenders.status, ['waiting', 'drawing']))
  }
  async files() {
    return (await this.db().select().from(brandFilmFiles).orderBy(desc(brandFilmFiles.createdAt))).map(fileOf)
  }
  async putFile(file: NewFilmFile, by: string) {
    return this.db().transaction(async (tx) => {
      const [before] = await tx.select().from(brandFilmFiles).where(eq(brandFilmFiles.name, file.name)).for('update')
      const [row] = before
        ? await tx.update(brandFilmFiles).set({ ...file, createdBy: by, createdAt: sql`now()` }).where(eq(brandFilmFiles.id, before.id)).returning()
        : await tx.insert(brandFilmFiles).values({ ...file, createdBy: by }).returning()
      return { file: fileOf(row!), before: before ? fileOf(before) : null }
    })
  }
  async removeFile(fileId: string) {
    await this.db().delete(brandFilmFiles).where(eq(brandFilmFiles.id, fileId))
  }
  async fileUses(sha256: string) {
    const rows = await this.db().select({ id: brandFilmFiles.id }).from(brandFilmFiles).where(or(eq(brandFilmFiles.sha256, sha256), eq(brandFilmFiles.soundSha256, sha256))).limit(1)
    return rows.length > 0
  }
  async kit() {
    const [row] = await this.db().select({ kit: brandSoundKits.kit }).from(brandSoundKits).orderBy(desc(brandSoundKits.createdAt)).limit(1)
    return row ? { kit: soundKitSchema.parse(row.kit), own: true } : { kit: BASE_KIT, own: false }
  }
  async saveKit(kit: SoundKit, by: string) {
    await this.db().insert(brandSoundKits).values({ kit, createdBy: by })
    return kit
  }
}

export const defaultFilmStore = (): FilmStore => new DbFilmStore(() => brandDb())
