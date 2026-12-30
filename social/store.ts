import { randomUUID } from 'node:crypto'
import { asc, desc, eq, inArray, or, sql } from 'drizzle-orm'
import { brandDb, type DbHandle } from '../context'
import { brandFilmFiles, brandSocialMedia, brandSocialPosts } from '../schema'
import {
  createGraphicPostInputSchema,
  compareSocialPosts,
  socialDesignSchema,
  SocialPostError,
  updatePostInputSchema,
  uploadPostFieldsSchema,
  type CreateGraphicPostInput,
  type MediaSlot,
  type SocialActor,
  type SocialCaptions,
  type SocialDesign,
  type SocialMedia,
  type SocialNetwork,
  type SocialPost,
  type SocialPostStatus,
  type UpdatePostInput,
  type UploadPostFields,
} from './types'
import { said } from '../said'

/**
 * The social post library (Brand › Social). The store owns the post rules so
 * every caller — the tab's routes and the assistant's kernel tools — gets the
 * same guards: graphics carry a format and their copy, uploads carry files
 * and no graphic, captions only for networks the post targets. Fail loud.
 */

export type NewMedia = { name: string; mime: string; size: number; sha256: string }

export type SocialPostStore = {
  /** Newest first by the post's date (date, or its creation day when it has none): compareSocialPosts. */
  list(filter?: { status?: SocialPostStatus }): Promise<SocialPost[]>
  get(postId: string): Promise<SocialPost | null>
  createGraphic(input: CreateGraphicPostInput, actor: SocialActor): Promise<SocialPost>
  /** An uploaded post with its files in order (the first is the cover); none is a text-only post. */
  createUpload(fields: UploadPostFields, media: readonly NewMedia[], actor: SocialActor): Promise<SocialPost>
  update(input: UpdatePostInput): Promise<SocialPost>
  /** Removes the post and its media rows; returns the media it had (the caller frees unreferenced bytes). */
  remove(postId: string): Promise<SocialMedia[]>
  getMedia(mediaId: string): Promise<SocialMedia | null>
  /**
   * Sets an uploaded post's files to exactly `slots`, in order (kept rows keep
   * their id, so their links stay; new bytes get new rows). Returns the post
   * and the media rows it no longer has (the caller frees unreferenced bytes).
   */
  setMedia(postId: string, slots: readonly MediaSlot[]): Promise<{ post: SocialPost; dropped: SocialMedia[] }>
  /** What an uploaded post's files were drawn from; null once someone changes the files by hand. */
  setDesign(postId: string, design: SocialDesign | null): Promise<SocialPost>
  /** Whether any post or film still uses these bytes (blobs are content-addressed and shared). */
  blobInUse(sha256: string): Promise<boolean>
}

function actorColumns(actor: SocialActor): { createdBy: string; createdByKind: 'user' | 'agent' } {
  return actor.kind === 'user' ? { createdBy: actor.userId, createdByKind: 'user' } : { createdBy: actor.id, createdByKind: 'agent' }
}

/** Captions follow the networks: a network taken off the post takes its caption with it. */
function keepTargeted(captions: SocialCaptions, networks: readonly SocialNetwork[]): SocialCaptions {
  const out: SocialCaptions = {}
  for (const n of networks) if (captions[n] !== undefined) out[n] = captions[n]
  return out
}

function notFound(postId: string): never {
  throw new SocialPostError('not_found', said('brand_social_no_post', { id: postId }))
}

/** Applies a parsed patch to a post (shared by both stores). */
function patched(post: SocialPost, input: ReturnType<typeof updatePostInputSchema.parse>, now: string): SocialPost {
  if (post.source === 'upload' && (input.graphic !== undefined || input.format !== undefined)) {
    throw new SocialPostError('invalid', said('brand_social_upload_fixed'))
  }
  const networks = input.networks ?? post.networks
  const subreddit = input.subreddit === undefined ? post.subreddit : input.subreddit
  if (input.subreddit && !networks.includes('reddit')) {
    throw new SocialPostError('invalid', said('brand_social_subreddit_reddit'))
  }
  if (input.captions) {
    const stray = Object.keys(input.captions).filter((n) => !networks.includes(n as SocialNetwork))
    if (stray.length) throw new SocialPostError('invalid', said('brand_social_captions_stray', { networks: stray.join(', ') }))
  }
  return {
    ...post,
    ...(input.title === undefined ? {} : { title: input.title }),
    ...(input.format === undefined ? {} : { format: input.format }),
    ...(input.graphic === undefined ? {} : { graphic: input.graphic }),
    ...(input.status === undefined ? {} : { status: input.status }),
    ...(input.plannedFor === undefined ? {} : { plannedFor: input.plannedFor }),
    networks,
    captions: keepTargeted(input.captions ?? post.captions, networks),
    // Like a caption, the subreddit goes with Reddit when it is taken off the post.
    subreddit: networks.includes('reddit') ? subreddit : null,
    updatedAt: now,
  }
}

/** The guards both stores share for setMedia: an uploaded post, kept ids belong to it, no id twice. No files is allowed (owner wish f841cf30: a post without an image). */
function checkSlots(post: SocialPost, slots: readonly MediaSlot[]): void {
  if (post.source !== 'upload') throw new SocialPostError('invalid', said('brand_social_graphic_no_files'))
  const seen = new Set<string>()
  for (const s of slots) {
    if (!('keep' in s)) continue
    if (!post.media.some((m) => m.id === s.keep)) throw new SocialPostError('not_found', said('brand_social_no_file_on_post', { file: s.keep, post: post.id }))
    if (seen.has(s.keep)) throw new SocialPostError('invalid', said('brand_social_file_twice', { id: s.keep }))
    seen.add(s.keep)
  }
}

export class InMemorySocialPostStore implements SocialPostStore {
  private readonly posts = new Map<string, SocialPost>()
  private clock = 0

  private now(): string {
    // Strictly increasing so "newest first" is deterministic in tests.
    this.clock += 1
    return new Date(Date.UTC(2026, 0, 1) + this.clock * 1000).toISOString()
  }

  async list(filter: { status?: SocialPostStatus } = {}): Promise<SocialPost[]> {
    return [...this.posts.values()]
      .filter((p) => filter.status === undefined || p.status === filter.status)
      .sort(compareSocialPosts)
      .map((p) => structuredClone(p))
  }

  async get(postId: string): Promise<SocialPost | null> {
    const post = this.posts.get(postId)
    return post ? structuredClone(post) : null
  }

  async createGraphic(input: CreateGraphicPostInput, actor: SocialActor): Promise<SocialPost> {
    const parsed = createGraphicPostInputSchema.parse(input)
    const now = this.now()
    const post: SocialPost = {
      id: randomUUID(),
      title: parsed.title,
      source: 'graphic',
      format: parsed.format,
      graphic: parsed.graphic,
      design: null,
      networks: parsed.networks,
      captions: parsed.captions,
      status: parsed.status,
      plannedFor: parsed.plannedFor,
      subreddit: parsed.subreddit,
      media: [],
      ...actorColumns(actor),
      createdAt: now,
      updatedAt: now,
    }
    this.posts.set(post.id, post)
    return structuredClone(post)
  }

  async createUpload(fields: UploadPostFields, media: readonly NewMedia[], actor: SocialActor): Promise<SocialPost> {
    const parsed = uploadPostFieldsSchema.parse(fields)
    const now = this.now()
    const id = randomUUID()
    const post: SocialPost = {
      id,
      title: parsed.title,
      source: 'upload',
      format: null,
      graphic: null,
      design: null,
      networks: parsed.networks,
      captions: parsed.captions,
      status: parsed.status,
      plannedFor: parsed.plannedFor,
      subreddit: parsed.subreddit,
      media: media.map((m, position) => ({ id: randomUUID(), postId: id, position, ...m })),
      ...actorColumns(actor),
      createdAt: now,
      updatedAt: now,
    }
    this.posts.set(id, post)
    return structuredClone(post)
  }

  async update(input: UpdatePostInput): Promise<SocialPost> {
    const parsed = updatePostInputSchema.parse(input)
    const post = this.posts.get(parsed.postId) ?? notFound(parsed.postId)
    const next = patched(post, parsed, this.now())
    this.posts.set(next.id, next)
    return structuredClone(next)
  }

  async remove(postId: string): Promise<SocialMedia[]> {
    const post = this.posts.get(postId) ?? notFound(postId)
    this.posts.delete(postId)
    return post.media
  }

  async getMedia(mediaId: string): Promise<SocialMedia | null> {
    for (const p of this.posts.values()) {
      const m = p.media.find((x) => x.id === mediaId)
      if (m) return { ...m }
    }
    return null
  }

  async setMedia(postId: string, slots: readonly MediaSlot[]): Promise<{ post: SocialPost; dropped: SocialMedia[] }> {
    const post = this.posts.get(postId) ?? notFound(postId)
    checkSlots(post, slots)
    const media: SocialMedia[] = slots.map((s, position) =>
      'keep' in s
        ? { ...(post.media.find((m) => m.id === s.keep) as SocialMedia), position }
        : { id: randomUUID(), postId, position, ...s.add },
    )
    const kept = new Set(media.map((m) => m.id))
    const dropped = post.media.filter((m) => !kept.has(m.id))
    const next = { ...post, media, updatedAt: this.now() }
    this.posts.set(postId, next)
    return { post: structuredClone(next), dropped }
  }

  async setDesign(postId: string, design: SocialDesign | null): Promise<SocialPost> {
    const post = this.posts.get(postId) ?? notFound(postId)
    const next = { ...post, design, updatedAt: this.now() }
    this.posts.set(postId, next)
    return structuredClone(next)
  }

  async blobInUse(sha256: string): Promise<boolean> {
    return [...this.posts.values()].some((p) => p.media.some((m) => m.sha256 === sha256))
  }
}

type PostRow = typeof brandSocialPosts.$inferSelect
type MediaRow = typeof brandSocialMedia.$inferSelect

function toMedia(row: MediaRow): SocialMedia {
  return { id: row.id, postId: row.postId, position: row.position, name: row.name, mime: row.mime, size: row.size, sha256: row.sha256 }
}

function toPost(row: PostRow, media: MediaRow[]): SocialPost {
  return {
    id: row.id,
    title: row.title,
    source: row.source,
    format: row.format,
    graphic: row.graphic,
    design: row.design ? socialDesignSchema.parse(row.design) : null,
    networks: row.networks as SocialNetwork[],
    captions: row.captions as SocialCaptions,
    status: row.status,
    plannedFor: row.plannedFor,
    subreddit: row.subreddit,
    media: media.filter((m) => m.postId === row.id).sort((a, b) => a.position - b.position).map(toMedia),
    createdBy: row.createdBy,
    createdByKind: row.createdByKind,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

async function resolveDb(db: DbHandle) {
  return typeof db === 'function' ? await db() : db
}

/** The library on the brand_social_* tables (migration 0153); CHECKs back the store rules. */
export class DbSocialPostStore implements SocialPostStore {
  constructor(private readonly db: DbHandle) {}

  private async withMedia(rows: PostRow[]): Promise<SocialPost[]> {
    if (rows.length === 0) return []
    const database = await resolveDb(this.db)
    const media = await database
      .select()
      .from(brandSocialMedia)
      .where(inArray(brandSocialMedia.postId, rows.map((r) => r.id)))
    return rows.map((r) => toPost(r, media))
  }

  async list(filter: { status?: SocialPostStatus } = {}): Promise<SocialPost[]> {
    const database = await resolveDb(this.db)
    const base = database.select().from(brandSocialPosts)
    const rows = await (filter.status === undefined ? base : base.where(eq(brandSocialPosts.status, filter.status))).orderBy(
      sql`coalesce(${brandSocialPosts.plannedFor}, (${brandSocialPosts.createdAt} at time zone 'UTC')::date) desc`,
      desc(brandSocialPosts.createdAt),
    )
    return this.withMedia(rows)
  }

  async get(postId: string): Promise<SocialPost | null> {
    const database = await resolveDb(this.db)
    const rows = await database.select().from(brandSocialPosts).where(eq(brandSocialPosts.id, postId)).limit(1)
    const [post] = await this.withMedia(rows)
    return post ?? null
  }

  async createGraphic(input: CreateGraphicPostInput, actor: SocialActor): Promise<SocialPost> {
    const parsed = createGraphicPostInputSchema.parse(input)
    const database = await resolveDb(this.db)
    const rows = await database
      .insert(brandSocialPosts)
      .values({
        title: parsed.title,
        source: 'graphic',
        format: parsed.format,
        graphic: parsed.graphic,
        networks: parsed.networks,
        captions: parsed.captions,
        status: parsed.status,
        plannedFor: parsed.plannedFor,
        subreddit: parsed.subreddit,
        ...actorColumns(actor),
      })
      .returning()
    if (!rows[0]) throw new Error('brand social post insert returned no row')
    return toPost(rows[0], [])
  }

  async createUpload(fields: UploadPostFields, media: readonly NewMedia[], actor: SocialActor): Promise<SocialPost> {
    const parsed = uploadPostFieldsSchema.parse(fields)
    const database = await resolveDb(this.db)
    return database.transaction(async (tx) => {
      const rows = await tx
        .insert(brandSocialPosts)
        .values({
          title: parsed.title,
          source: 'upload',
          format: null,
          graphic: null,
          networks: parsed.networks,
          captions: parsed.captions,
          status: parsed.status,
          plannedFor: parsed.plannedFor,
          subreddit: parsed.subreddit,
          ...actorColumns(actor),
        })
        .returning()
      const post = rows[0]
      if (!post) throw new Error('brand social post insert returned no row')
      // A text-only post (no files) inserts no media rows.
      const mediaRows = media.length
        ? await tx
            .insert(brandSocialMedia)
            .values(media.map((m, position) => ({ postId: post.id, position, ...m })))
            .returning()
        : []
      return toPost(post, mediaRows)
    })
  }

  async update(input: UpdatePostInput): Promise<SocialPost> {
    const parsed = updatePostInputSchema.parse(input)
    const current = (await this.get(parsed.postId)) ?? notFound(parsed.postId)
    const next = patched(current, parsed, new Date().toISOString())
    const database = await resolveDb(this.db)
    const rows = await database
      .update(brandSocialPosts)
      .set({
        title: next.title,
        format: next.format,
        graphic: next.graphic,
        networks: next.networks,
        captions: next.captions,
        status: next.status,
        plannedFor: next.plannedFor,
        subreddit: next.subreddit,
        updatedAt: new Date(next.updatedAt),
      })
      .where(eq(brandSocialPosts.id, parsed.postId))
      .returning()
    if (!rows[0]) notFound(parsed.postId)
    return { ...toPost(rows[0], []), media: current.media }
  }

  async remove(postId: string): Promise<SocialMedia[]> {
    const database = await resolveDb(this.db)
    const media = await database.select().from(brandSocialMedia).where(eq(brandSocialMedia.postId, postId)).orderBy(asc(brandSocialMedia.position))
    const rows = await database.delete(brandSocialPosts).where(eq(brandSocialPosts.id, postId)).returning({ id: brandSocialPosts.id })
    if (!rows[0]) notFound(postId)
    return media.map(toMedia)
  }

  async getMedia(mediaId: string): Promise<SocialMedia | null> {
    const database = await resolveDb(this.db)
    const rows = await database.select().from(brandSocialMedia).where(eq(brandSocialMedia.id, mediaId)).limit(1)
    return rows[0] ? toMedia(rows[0]) : null
  }

  async setMedia(postId: string, slots: readonly MediaSlot[]): Promise<{ post: SocialPost; dropped: SocialMedia[] }> {
    const current = (await this.get(postId)) ?? notFound(postId)
    checkSlots(current, slots)
    const kept = new Set(slots.flatMap((s) => ('keep' in s ? [s.keep] : [])))
    const dropped = current.media.filter((m) => !kept.has(m.id))
    const database = await resolveDb(this.db)
    await database.transaction(async (tx) => {
      if (dropped.length) await tx.delete(brandSocialMedia).where(inArray(brandSocialMedia.id, dropped.map((m) => m.id)))
      // Park kept rows on negative positions first so (post_id, position) stays unique while they move.
      if (kept.size) {
        await tx
          .update(brandSocialMedia)
          .set({ position: sql`-1 - ${brandSocialMedia.position}` })
          .where(inArray(brandSocialMedia.id, [...kept]))
      }
      for (const [position, s] of slots.entries()) {
        if ('keep' in s) await tx.update(brandSocialMedia).set({ position }).where(eq(brandSocialMedia.id, s.keep))
        else await tx.insert(brandSocialMedia).values({ postId, position, ...s.add })
      }
      await tx.update(brandSocialPosts).set({ updatedAt: new Date() }).where(eq(brandSocialPosts.id, postId))
    })
    return { post: (await this.get(postId)) ?? notFound(postId), dropped }
  }

  async setDesign(postId: string, design: SocialDesign | null): Promise<SocialPost> {
    const database = await resolveDb(this.db)
    await database.update(brandSocialPosts).set({ design, updatedAt: new Date() }).where(eq(brandSocialPosts.id, postId))
    return (await this.get(postId)) ?? notFound(postId)
  }

  async blobInUse(sha256: string): Promise<boolean> {
    const database = await resolveDb(this.db)
    const posts = await database.select({ id: brandSocialMedia.id }).from(brandSocialMedia).where(eq(brandSocialMedia.sha256, sha256)).limit(1)
    if (posts.length > 0) return true
    // The film library keeps its files in the same store.
    const films = await database.select({ id: brandFilmFiles.id }).from(brandFilmFiles).where(or(eq(brandFilmFiles.sha256, sha256), eq(brandFilmFiles.soundSha256, sha256))).limit(1)
    return films.length > 0
  }
}

/** Production handle: the module's own connection (mod_brand), opened when a query runs (as defaultBrandStore). */
export function defaultSocialPostStore(): SocialPostStore {
  const db: DbHandle = () => brandDb()
  return new DbSocialPostStore(db)
}
