import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { liveSocial, socialJson } from '../../../../../../../../server/social'
import { parseMediaForm, personActor } from '../../../../../../../../social/http'
import { SocialPostError } from '../../../../../../../../social/types'
import { said } from '../../../../../../../../said'

/**
 * One file of an uploaded post (owner wish 61a2ab4a).
 * PUT multipart (one `files` entry): replace it in place — brand.social_media_replace.
 * DELETE: take it off the post — brand.social_media_remove.
 */
export const PUT: RequestHandler = ({ locals, params, request }) =>
  socialJson({ request, locals }, `Replacing a file of the social post ${params.id} (Brand › Social)`, async () => {
    await personActor({ request, locals })
    const { files } = await parseMediaForm(await request.formData())
    if (files.length !== 1) throw new SocialPostError('invalid', said('brand_social_replace_one'))
    return (await liveSocial().media()).replaceMedia(params.id, params.mediaId, files[0])
  })

export const DELETE: RequestHandler = ({ locals, params, request }) =>
  socialJson({ request, locals }, `Removing a file from the social post ${params.id} (Brand › Social)`, async () => {
    await personActor({ request, locals })
    return (await liveSocial().media()).removeMedia(params.id, params.mediaId)
  })
