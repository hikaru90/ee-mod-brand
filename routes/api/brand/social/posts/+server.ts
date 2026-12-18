import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { liveSocial, socialJson } from '../../../../../server/social'
import { parseUploadForm, personActor, readJson } from '../../../../../social/http'
import {
  createGraphicPostInputSchema,
  socialStatusSchema,
} from '../../../../../social/types'

/**
 * GET: the company's social posts, newest first (?status=draft|ready|posted).
 * POST JSON: a branded graphic post. POST multipart: an uploaded post (its
 * files + title, networks, captions, status, planned day) in one step.
 */
export const GET: RequestHandler = ({ locals, url, request }) =>
  socialJson({ request, locals }, 'Listing the social posts (Brand › Social)', async () => {
    await personActor({ request, locals })
    const raw = url.searchParams.get('status')
    const status = raw === null ? undefined : socialStatusSchema.parse(raw)
    return { posts: await liveSocial().posts.list(status === undefined ? {} : { status }) }
  })

export const POST: RequestHandler = ({ locals, request }) =>
  socialJson({ request, locals }, 'Creating a social post (Brand › Social)', async () => {
    const actor = await personActor({ request, locals })
    const social = liveSocial()
    if ((request.headers.get('content-type') ?? '').startsWith('multipart/form-data')) {
      const { fields, files } = await parseUploadForm(await request.formData())
      return (await social.media()).uploadPost(actor, fields, files)
    }
    return social.posts.createGraphic(
      createGraphicPostInputSchema.parse(await readJson(request)),
      actor,
    )
  })
