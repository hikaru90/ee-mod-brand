import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { liveSocial, socialJson } from '../../../../../../server/social'
import { personActor, readJson } from '../../../../../../social/http'
import { updatePostInputSchema } from '../../../../../../social/types'

/** PATCH: change a post (title, networks, captions, status, day; a graphic's format and copy). DELETE: remove it and its files. */
export const PATCH: RequestHandler = ({ locals, params, request }) =>
  socialJson({ request, locals }, `Changing the social post ${params.id} (Brand › Social)`, async () => {
    await personActor({ request, locals })
    const body = (await readJson(request)) as Record<string, unknown>
    return liveSocial().posts.update(updatePostInputSchema.parse({ ...body, postId: params.id }))
  })

export const DELETE: RequestHandler = ({ locals, params, request }) =>
  socialJson({ request, locals }, `Deleting the social post ${params.id} (Brand › Social)`, async () => {
    await personActor({ request, locals })
    await (await liveSocial().media()).deletePost(params.id)
  })
