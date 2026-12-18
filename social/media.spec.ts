import { createHash } from 'node:crypto'
import { beforeEach, describe, expect, it } from 'vitest'
import { createSocialMediaService, validateUploadFiles, withPdfType, type SocialBlobStore } from './media'
import { InMemorySocialPostStore } from './store'

const person = { kind: 'user' as const, userId: 'ana' }
const bytes = (s: string) => new TextEncoder().encode(s)

describe('validateUploadFiles', () => {
  const pdf = (name: string, content = '%PDF-1.7\n…') => ({ name, mime: 'application/pdf', bytes: bytes(content) })
  it('takes exactly one PDF (a LinkedIn document carousel), alone, and only a real PDF', () => {
    expect(() => validateUploadFiles([pdf('deck.pdf')], 1000)).not.toThrow()
    expect(() => validateUploadFiles([pdf('a.pdf'), pdf('b.pdf')], 1000)).toThrow(/exactly one PDF/)
    expect(() => validateUploadFiles([pdf('a.pdf'), { name: 'b.jpg', mime: 'image/jpeg', bytes: bytes('j') }], 1000)).toThrow(/exactly one PDF/)
    expect(() => validateUploadFiles([pdf('fake.pdf', 'not a pdf')], 1000)).toThrow(/isn’t a PDF/)
  })
  const img = (name: string) => ({ name, mime: 'image/jpeg', bytes: bytes(name) })
  it('takes images (a carousel) or exactly one video', () => {
    expect(() => validateUploadFiles([img('a.jpg'), img('b.jpg')], 1000)).not.toThrow()
    expect(() => validateUploadFiles([{ name: 'c.mp4', mime: 'video/mp4', bytes: bytes('x') }], 1000)).not.toThrow()
  })
  it('refuses nothing, unknown types, mixes, too many, empty and too large files', () => {
    // No files is a text-only post (owner wish f841cf30: the image is optional).
    expect(() => validateUploadFiles([], 1000)).not.toThrow()
    expect(() => validateUploadFiles([{ name: 'a.txt', mime: 'text/plain', bytes: bytes('x') }], 1000)).toThrow(/supported/)
    expect(() => validateUploadFiles([img('a.jpg'), { name: 'c.mp4', mime: 'video/mp4', bytes: bytes('x') }], 1000)).toThrow(/exactly one video/)
    expect(() => validateUploadFiles(Array.from({ length: 11 }, (_, i) => img(`${i}.jpg`)), 1000)).toThrow(/at most 10/)
    expect(() => validateUploadFiles([{ name: 'e.png', mime: 'image/png', bytes: new Uint8Array() }], 1000)).toThrow(/empty/)
    expect(() => validateUploadFiles([img('big.jpg')], 3)).toThrow(/larger than/)
    expect(() => validateUploadFiles([img('  ')], 1000)).toThrow(/needs a name/)
  })
})

/** Content-addressed bytes in memory (the app wires the disk store). */
function memoryBlobs(): SocialBlobStore & { has(sha: string): boolean } {
  const blobs = new Map<string, Uint8Array>()
  return {
    async put(b) {
      const sha256 = createHash('sha256').update(b).digest('hex')
      blobs.set(sha256, b)
      return { sha256, size: b.byteLength }
    },
    async get(sha) {
      const b = blobs.get(sha)
      if (!b) throw new Error(`no blob ${sha}`)
      return b
    },
    async remove(sha) {
      blobs.delete(sha)
    },
    has: (sha) => blobs.has(sha),
  }
}

describe('social media service', () => {
  let blobs: ReturnType<typeof memoryBlobs>
  beforeEach(() => {
    blobs = memoryBlobs()
  })

  it('stores the bytes, reads them back, and frees them with the last post that uses them', async () => {
    const posts = new InMemorySocialPostStore()
    const media = createSocialMediaService({ posts, blobs, maxUploadBytes: 1000 })
    const file = { name: 'team.png', mime: 'image/png', bytes: bytes('png-bytes') }
    const a = await media.uploadPost(person, { title: 'A', networks: ['instagram'] }, [file])
    const b = await media.uploadPost(person, { title: 'B', networks: ['linkedin'] }, [file])
    const read = await media.readMedia(a.media[0].id)
    expect(new TextDecoder().decode(read.bytes)).toBe('png-bytes')
    expect(read.media).toMatchObject({ name: 'team.png', mime: 'image/png', size: 9 })

    await media.deletePost(a.id)
    expect(blobs.has(b.media[0].sha256)).toBe(true)
    await media.deletePost(b.id)
    expect(blobs.has(b.media[0].sha256)).toBe(false)
    await expect(media.readMedia(b.media[0].id)).rejects.toMatchObject({ code: 'not_found' })
  })

  it('edits an uploaded post afterwards: add, replace, reorder, remove (owner wish 61a2ab4a)', async () => {
    const posts = new InMemorySocialPostStore()
    const media = createSocialMediaService({ posts, blobs, maxUploadBytes: 1000 })
    const img = (name: string) => ({ name, mime: 'image/jpeg', bytes: bytes(name) })
    const post = await media.uploadPost(person, { title: 'C', networks: ['instagram'] }, [img('a.jpg'), img('b.jpg')])
    const added = await media.addMedia(post.id, [img('c.jpg')], 1)
    expect(added.media.map((m) => m.name)).toEqual(['a.jpg', 'c.jpg', 'b.jpg'])
    const reordered = await media.reorderMedia(post.id, [added.media[2].id, added.media[0].id, added.media[1].id])
    expect(reordered.media.map((m) => m.name)).toEqual(['b.jpg', 'a.jpg', 'c.jpg'])
    const oldA = reordered.media[1]
    const replaced = await media.replaceMedia(post.id, oldA.id, img('d.jpg'))
    expect(replaced.media.map((m) => m.name)).toEqual(['b.jpg', 'd.jpg', 'c.jpg'])
    expect(blobs.has(oldA.sha256)).toBe(false)
    const removed = await media.removeMedia(post.id, replaced.media[0].id)
    expect(removed.media.map((m) => [m.position, m.name])).toEqual([
      [0, 'd.jpg'],
      [1, 'c.jpg'],
    ])
    await expect(media.reorderMedia(post.id, [removed.media[0].id])).rejects.toThrow(/every file/)
  })

  it('a file taken off one post keeps its bytes while another post uses them', async () => {
    const posts = new InMemorySocialPostStore()
    const media = createSocialMediaService({ posts, blobs, maxUploadBytes: 1000 })
    const shared = { name: 'shared.png', mime: 'image/png', bytes: bytes('shared') }
    const a = await media.uploadPost(person, { title: 'A', networks: ['instagram'] }, [shared, { name: 'x.png', mime: 'image/png', bytes: bytes('x') }])
    await media.uploadPost(person, { title: 'B', networks: ['instagram'] }, [shared])
    await media.removeMedia(a.id, a.media[0].id)
    expect(blobs.has(a.media[0].sha256)).toBe(true)
  })

  it('media edits keep the post valid: one video or PDF alone, the last file may go (text-only), graphics have none', async () => {
    const posts = new InMemorySocialPostStore()
    const media = createSocialMediaService({ posts, blobs, maxUploadBytes: 1000 })
    const video = { name: 'v.mp4', mime: 'video/mp4', bytes: bytes('v') }
    const clip = await media.uploadPost(person, { title: 'V', networks: ['tiktok'] }, [video])
    await expect(media.addMedia(clip.id, [{ name: 'a.jpg', mime: 'image/jpeg', bytes: bytes('a') }])).rejects.toThrow(/exactly one video/)
    const swapped = await media.replaceMedia(clip.id, clip.media[0].id, { name: 'w.webm', mime: 'video/webm', bytes: bytes('w') })
    expect(swapped.media.map((m) => m.name)).toEqual(['w.webm'])
    // Deleting the image/video (owner wish f841cf30): the post stays, with no files.
    const bare = await media.removeMedia(clip.id, swapped.media[0].id)
    expect(bare.media).toEqual([])
    await expect(posts.get(clip.id)).resolves.toMatchObject({ media: [] })
    const g = await posts.createGraphic(
      { title: 'G', format: 'square', graphic: { headline: 'H', body: '', cta: '', mode: 'light' }, networks: ['x'] },
      person,
    )
    await expect(media.addMedia(g.id, [video])).rejects.toThrow(/only uploaded posts/)
  })

  it('replaces a file with a PDF, and a PDF with a PDF (LinkedIn document posts, wish 97c67476)', async () => {
    const posts = new InMemorySocialPostStore()
    const media = createSocialMediaService({ posts, blobs, maxUploadBytes: 1000 })
    const pdf = (name: string, content = '%PDF-1.7\n…') => ({ name, mime: 'application/pdf', bytes: bytes(content) })
    const post = await media.uploadPost(person, { title: 'D', networks: ['linkedin'] }, [{ name: 'a.jpg', mime: 'image/jpeg', bytes: bytes('a') }])
    const doc = await media.replaceMedia(post.id, post.media[0].id, pdf('deck.pdf'))
    expect(doc.media.map((m) => [m.name, m.mime])).toEqual([['deck.pdf', 'application/pdf']])
    const again = await media.replaceMedia(post.id, doc.media[0].id, pdf('deck-v2.pdf', '%PDF-1.7\nv2'))
    expect(again.media.map((m) => m.name)).toEqual(['deck-v2.pdf'])
    // A PDF the browser declared without a type is recognised by its header.
    const typeless = withPdfType({ name: 'deck-v3.pdf', mime: '', bytes: bytes('%PDF-1.7\nv3') })
    const third = await media.replaceMedia(post.id, again.media[0].id, typeless)
    expect(third.media.map((m) => m.mime)).toEqual(['application/pdf'])
    expect(withPdfType({ name: 'x.bin', mime: '', bytes: bytes('nope') }).mime).toBe('')
    // An emptied post takes a PDF back.
    const bare = await media.removeMedia(post.id, third.media[0].id)
    const back = await media.addMedia(bare.id, [pdf('deck.pdf')])
    expect(back.media.map((m) => m.mime)).toEqual(['application/pdf'])
  })

  it('a refused upload stores nothing', async () => {
    const posts = new InMemorySocialPostStore()
    const media = createSocialMediaService({ posts, blobs, maxUploadBytes: 1000 })
    await expect(media.uploadPost(person, { title: 'X', networks: ['x'] }, [{ name: 'a.txt', mime: 'text/plain', bytes: bytes('t') }])).rejects.toThrow()
    await expect(posts.list()).resolves.toEqual([])
  })
})

describe('a post without an image (owner wish f841cf30)', () => {
  it('uploads a text-only Reddit post with its subreddit', async () => {
    const posts = new InMemorySocialPostStore()
    const media = createSocialMediaService({ posts, blobs: memoryBlobs(), maxUploadBytes: 1000 })
    const post = await media.uploadPost(person, { title: 'AMA', networks: ['reddit'], status: 'posted', plannedFor: '2026-12-01', subreddit: 'r/sveltejs' }, [])
    expect(post).toMatchObject({ source: 'upload', media: [], networks: ['reddit'], subreddit: 'sveltejs', plannedFor: '2026-12-01' })
  })
})
