import { error } from '@sveltejs/kit'
import { z } from 'zod'
import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { liveGuideStore } from '../../../../../../guide/tools'
import { tr } from '../../../../../../server/say'

/** GET: a picture of the brand guideline (any signed-in member; its content never changes under its id). */
export const GET: RequestHandler = async (event) => {
  const { locals, params } = event
  if (!locals.user) error(401, await tr(event, 'brand_sign_in_first'))
  const id = z.string().uuid().safeParse(params.id)
  const picture = id.success ? await (await liveGuideStore()).picture(id.data) : null
  if (!picture) error(404, await tr(event, 'brand_guide_picture_missing'))
  return new Response(picture.bytes as unknown as BodyInit, {
    headers: { 'content-type': picture.mime, 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' },
  })
}
