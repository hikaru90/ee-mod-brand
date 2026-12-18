import { withPdfType, type UploadFile } from './media'
import { error, json } from '@sveltejs/kit'
import { readerLocale, type ReaderRequestEvent } from 'eigen-sdk/official'
import { z } from 'zod'
import { SocialPostError, uploadPostFieldsSchema, type SocialActor, type UploadPostFields } from './types'
import { said, say } from '../said'

/**
 * The Brand › Social tab's seam onto the library: every signed-in member works
 * on the company's posts (like Material, the posts are company material, not
 * guidelines). SocialPostError → its HTTP status with a plain sentence; a
 * schema failure → 400 naming the field; anything else is a real failure.
 */

const STATUS: Record<SocialPostError['code'], number> = { not_found: 404, invalid: 400, unavailable: 503, upstream: 502 }

export async function personActor(reader: {
  request: Request
  locals: { user?: { id: string } | null }
}): Promise<SocialActor & { kind: 'user' }> {
  const user = reader.locals.user
  if (!user) error(401, say(said('brand_sign_in_first'), await readerLocale(reader satisfies ReaderRequestEvent)))
  return { kind: 'user', userId: user.id }
}

export async function socialJson(run: () => Promise<unknown>): Promise<Response> {
  try {
    const out = await run()
    return out === undefined ? new Response(null, { status: 204 }) : json(out)
  } catch (err) {
    if (err instanceof SocialPostError) return json({ message: err.message }, { status: STATUS[err.code] })
    if (err instanceof z.ZodError) {
      const issue = err.issues[0]
      const field = issue?.path.join('.')
      return json({ message: field ? `${field}: ${issue.message}` : (issue?.message ?? 'Invalid input') }, { status: 400 })
    }
    throw err
  }
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json()
  } catch {
    throw new SocialPostError('invalid', said('brand_body_not_json'))
  }
}

/** The media-edit form: the `files`, and for adding an optional `at` (0-based insert position). */
export async function parseMediaForm(form: FormData): Promise<{ files: UploadFile[]; at: number | undefined }> {
  const files: UploadFile[] = []
  for (const v of form.getAll('files')) {
    if (typeof v === 'string') continue
    files.push(withPdfType({ name: v.name, mime: v.type, bytes: new Uint8Array(await v.arrayBuffer()) }))
  }
  const raw = form.get('at')
  const at = typeof raw === 'string' && raw !== '' ? z.coerce.number().int().min(0).parse(raw) : undefined
  return { files, at }
}

/** The upload form: title, networks[], status, plannedFor, subreddit, caption_<network>, and the files (none: a text-only post). */
export async function parseUploadForm(form: FormData): Promise<{ fields: UploadPostFields; files: UploadFile[] }> {
  const str = (k: string) => {
    const v = form.get(k)
    return typeof v === 'string' ? v : undefined
  }
  const networks = form.getAll('networks').filter((v): v is string => typeof v === 'string')
  const captions: Record<string, string> = {}
  for (const n of networks) {
    const c = str(`caption_${n}`)?.trim()
    if (c) captions[n] = c
  }
  const planned = str('plannedFor')?.trim()
  const subreddit = str('subreddit')?.trim()
  const fields = uploadPostFieldsSchema.parse({
    title: str('title') ?? '',
    networks,
    captions,
    status: str('status') || 'draft',
    plannedFor: planned ? planned : null,
    subreddit: subreddit ? subreddit : null,
  })
  const files: UploadFile[] = []
  for (const v of form.getAll('files')) {
    if (typeof v === 'string') continue
    files.push(withPdfType({ name: v.name, mime: v.type, bytes: new Uint8Array(await v.arrayBuffer()) }))
  }
  return { fields, files }
}
