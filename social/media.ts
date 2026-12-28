import type { SocialPostStore } from './store'
import {
  SOCIAL_DOCUMENT_TYPES,
  SOCIAL_IMAGE_TYPES,
  SOCIAL_MAX_IMAGES,
  SOCIAL_VIDEO_TYPES,
  SocialPostError,
  type MediaSlot,
  type SocialActor,
  type SocialDesign,
  type SocialMedia,
  type SocialPost,
  type UploadPostFields,
} from './types'
import { said } from '../said'

/**
 * Uploaded social posts (Brand › Social): the files' bytes go to a
 * content-addressed blob store (wired in $lib/server/brand/social: on disk next
 * to the Drive, like the company logo), the post and its media rows to Postgres. A post is images (one, or a carousel
 * of up to SOCIAL_MAX_IMAGES), exactly one video, or exactly one PDF (a
 * LinkedIn document carousel, its pages the slides). The type is the browser's
 * declared MIME type, checked against the allowed formats; anything else is
 * refused loud.
 */

export type UploadFile = { name: string; mime: string; bytes: Uint8Array }

/** Content-addressed bytes (the app wires the disk store next to the Drive; tests use memory). */
export type SocialBlobStore = {
  put(bytes: Uint8Array): Promise<{ sha256: string; size: number }>
  get(sha256: string): Promise<Uint8Array>
  remove(sha256: string): Promise<void>
}

const IMAGES: readonly string[] = SOCIAL_IMAGE_TYPES
const VIDEOS: readonly string[] = SOCIAL_VIDEO_TYPES
const DOCUMENTS: readonly string[] = SOCIAL_DOCUMENT_TYPES
/** Every PDF starts with these bytes; a file that only claims the type is refused. */
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d] // %PDF-

/**
 * A PDF whose declared type the browser or agent left blank or generic
 * (some systems send '' or application/octet-stream for .pdf) is still a PDF:
 * the file's own %PDF- header decides (structure, not meaning). Every other
 * type stays as declared and is checked as before.
 */
export function withPdfType(file: UploadFile): UploadFile {
  const isPdf = PDF_MAGIC.every((b, i) => file.bytes[i] === b)
  return isPdf && file.mime !== 'application/pdf' ? { ...file, mime: 'application/pdf' } : file
}

/** An uploaded post's files: none is fine (a text-only post, owner wish f841cf30 — the image is optional). */
export function validateUploadFiles(files: readonly UploadFile[], maxBytes: number): void {
  validateEachFile(files, maxBytes)
  validateComposition(files.map((f) => f.mime))
}

/** Each file on its own: a name, an allowed type, not empty, a real PDF, within the size limit. */
function validateEachFile(files: readonly UploadFile[], maxBytes: number): void {
  for (const f of files) {
    if (!f.name.trim()) throw new SocialPostError('invalid', said('brand_social_file_no_name'))
    if (!IMAGES.includes(f.mime) && !VIDEOS.includes(f.mime) && !DOCUMENTS.includes(f.mime)) {
      throw new SocialPostError('invalid', said('brand_social_file_unsupported', { name: f.name }))
    }
    if (f.bytes.byteLength === 0) throw new SocialPostError('invalid', said('brand_social_file_empty', { name: f.name }))
    if (DOCUMENTS.includes(f.mime) && !PDF_MAGIC.every((b, i) => f.bytes[i] === b)) {
      throw new SocialPostError('invalid', said('brand_social_file_not_pdf', { name: f.name }))
    }
    if (f.bytes.byteLength > maxBytes) {
      throw new SocialPostError('invalid', said('brand_social_file_too_large', { name: f.name, mb: Math.round(maxBytes / (1024 * 1024)) }))
    }
  }
}

/** The post's whole set of files: images (up to SOCIAL_MAX_IMAGES), or exactly one video, or exactly one PDF. */
function validateComposition(mimes: readonly string[]): void {
  const documents = mimes.filter((t) => DOCUMENTS.includes(t)).length
  if (documents > 0 && mimes.length > 1) throw new SocialPostError('invalid', said('brand_social_pdf_alone'))
  const videos = mimes.filter((t) => VIDEOS.includes(t)).length
  if (videos > 0 && mimes.length > 1) throw new SocialPostError('invalid', said('brand_social_video_alone'))
  if (mimes.length > SOCIAL_MAX_IMAGES) throw new SocialPostError('invalid', said('brand_social_carousel_max', { max: SOCIAL_MAX_IMAGES }))
}

export type SocialMediaService = {
  uploadPost(actor: SocialActor, fields: UploadPostFields, files: readonly UploadFile[]): Promise<SocialPost>
  deletePost(postId: string): Promise<void>
  readMedia(mediaId: string): Promise<{ media: SocialMedia; bytes: Uint8Array }>
  /**
   * Editing an uploaded post's files afterwards (owner wish 61a2ab4a). Every
   * change is checked against the whole resulting set (images up to the
   * carousel limit, or one video, or one PDF); a file taken off the post
   * frees its bytes only when no other post still uses them.
   */
  addMedia(postId: string, files: readonly UploadFile[], at?: number): Promise<SocialPost>
  replaceMedia(postId: string, mediaId: string, file: UploadFile): Promise<SocialPost>
  removeMedia(postId: string, mediaId: string): Promise<SocialPost>
  reorderMedia(postId: string, mediaIds: readonly string[]): Promise<SocialPost>
  /** A post drawn from the design system: all its files at once, and what they were drawn from. */
  designPost(target: { postId: string } | { actor: SocialActor; fields: UploadPostFields }, design: SocialDesign, files: readonly UploadFile[]): Promise<SocialPost>
}

export function createSocialMediaService(deps: { posts: SocialPostStore; blobs: SocialBlobStore; maxUploadBytes: number }): SocialMediaService {
  async function current(postId: string): Promise<SocialPost> {
    const post = await deps.posts.get(postId)
    if (!post) throw new SocialPostError('not_found', said('brand_social_no_post', { id: postId }))
    if (post.source !== 'upload') throw new SocialPostError('invalid', said('brand_social_graphic_no_files'))
    return post
  }
  function mediaOf(post: SocialPost, mediaId: string): SocialMedia {
    const m = post.media.find((x) => x.id === mediaId)
    if (!m) throw new SocialPostError('not_found', said('brand_social_no_file_on_post', { file: mediaId, post: post.id }))
    return m
  }
  async function store(files: readonly UploadFile[]): Promise<MediaSlot[]> {
    const out: MediaSlot[] = []
    for (const f of files) {
      const { sha256, size } = await deps.blobs.put(f.bytes)
      out.push({ add: { name: f.name.trim().slice(0, 255), mime: f.mime, size, sha256 } })
    }
    return out
  }
  /**
   * Applies the new set; bytes taken off the post go only when nothing else uses them (they are
   * content-addressed and shared). Files changed by hand are no longer what a design drew: it is let go of.
   */
  async function apply(postId: string, slots: readonly MediaSlot[], design: SocialDesign | null = null): Promise<SocialPost> {
    const { post: before, dropped } = await deps.posts.setMedia(postId, slots)
    const post = before.design || design ? await deps.posts.setDesign(postId, design) : before
    for (const sha of new Set(dropped.map((m) => m.sha256))) {
      if (!(await deps.posts.blobInUse(sha))) await deps.blobs.remove(sha)
    }
    return post
  }
  const keepAll = (post: SocialPost): MediaSlot[] => post.media.map((m) => ({ keep: m.id }))

  return {
    async addMedia(postId, files, at) {
      const post = await current(postId)
      if (files.length === 0) throw new SocialPostError('invalid', said('brand_social_add_a_file'))
      validateEachFile(files, deps.maxUploadBytes)
      validateComposition([...post.media.map((m) => m.mime), ...files.map((f) => f.mime)])
      const index = at === undefined ? post.media.length : Math.max(0, Math.min(at, post.media.length))
      const slots = keepAll(post)
      slots.splice(index, 0, ...(await store(files)))
      return apply(postId, slots)
    },
    async replaceMedia(postId, mediaId, file) {
      const post = await current(postId)
      const old = mediaOf(post, mediaId)
      validateEachFile([file], deps.maxUploadBytes)
      validateComposition(post.media.map((m) => (m.id === old.id ? file.mime : m.mime)))
      const [added] = await store([file])
      return apply(postId, post.media.map((m) => (m.id === old.id ? added : { keep: m.id })))
    },
    async removeMedia(postId, mediaId) {
      const post = await current(postId)
      mediaOf(post, mediaId)
      // Taking off the last file leaves a text-only post (owner wish f841cf30: the image is deletable).
      return apply(postId, post.media.filter((m) => m.id !== mediaId).map((m) => ({ keep: m.id })))
    },
    async reorderMedia(postId, mediaIds) {
      const post = await current(postId)
      const ids = new Set(mediaIds)
      if (ids.size !== mediaIds.length || mediaIds.length !== post.media.length || !post.media.every((m) => ids.has(m.id))) {
        throw new SocialPostError('invalid', said('brand_social_reorder_all'))
      }
      return apply(postId, mediaIds.map((id) => ({ keep: id })))
    },
    async designPost(target, design, files) {
      validateUploadFiles(files, deps.maxUploadBytes)
      if ('postId' in target) {
        await current(target.postId)
        return apply(target.postId, await store(files), design)
      }
      const post = await this.uploadPost(target.actor, target.fields, files)
      return deps.posts.setDesign(post.id, design)
    },
    async uploadPost(actor, fields, files) {
      validateUploadFiles(files, deps.maxUploadBytes)
      const stored = []
      for (const f of files) {
        const { sha256, size } = await deps.blobs.put(f.bytes)
        stored.push({ name: f.name.trim().slice(0, 255), mime: f.mime, size, sha256 })
      }
      return deps.posts.createUpload(fields, stored, actor)
    },
    async deletePost(postId) {
      const media = await deps.posts.remove(postId)
      for (const sha of new Set(media.map((m) => m.sha256))) {
        if (!(await deps.posts.blobInUse(sha))) await deps.blobs.remove(sha)
      }
    },
    async readMedia(mediaId) {
      const media = await deps.posts.getMedia(mediaId)
      if (!media) throw new SocialPostError('not_found', said('brand_social_no_media', { id: mediaId }))
      return { media, bytes: await deps.blobs.get(media.sha256) }
    },
  }
}
