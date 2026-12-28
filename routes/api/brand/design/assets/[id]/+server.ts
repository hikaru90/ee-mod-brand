import { error } from '@sveltejs/kit'
import { z } from 'zod'
import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { defaultDesignAssetStore } from '../../../../../../design/assets'
import { tr } from '../../../../../../server/say'
import { guideRoute } from '../../../handler'

/** GET: a font or picture of the design system (any signed-in member; its content never changes under its id). */
export const GET: RequestHandler = async (event) => {
  const { locals, params } = event
  if (!locals.user) error(401, await tr(event, 'brand_sign_in_first'))
  const id = z.string().uuid().safeParse(params.id)
  const file = id.success ? await defaultDesignAssetStore().file(id.data) : null
  if (!file) error(404, await tr(event, 'brand_ds_asset_gone'))
  return new Response(file.bytes as unknown as BodyInit, {
    headers: { 'content-type': file.mime, 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' },
  })
}

/** DELETE: out of the design system; refused while the style in use needs it. */
export const DELETE: RequestHandler = (event) => guideRoute('brand.design_asset_remove', { assetId: event.params.id }, event)
