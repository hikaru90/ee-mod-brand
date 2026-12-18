import { error, json } from '@sveltejs/kit'
import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { liveMaterialChat, suggestMaterialTexts } from '../../../../../material/texts'
import { MaterialError, materialTextInputSchema } from '../../../../../material/types'
import { materialFailure } from '../../../../../server/material'
import { defaultBrandStore } from '../../../../../store'
import { tr } from '../../../../../server/say'
import { said } from '../../../../../said'

/**
 * POST { formatId, brief?, locale? }: three copy variants for the piece in
 * the brand voice — the same as the brand.material_text_suggest tool. Saves
 * nothing. No AI provider → 503 with a plain sentence; the provider failing → 502.
 */
export const POST: RequestHandler = async ({ locals, request }) => {
  if (!locals.user) error(401, await tr({ request, locals }, 'brand_sign_in_first'))
  const attempted = 'Writing texts for brand material (Brand › Material)'
  try {
    let body: unknown
    try {
      body = await request.json()
    } catch {
      throw new MaterialError('invalid', said('brand_body_not_json'))
    }
    const i = materialTextInputSchema.parse(body)
    return json(
      await suggestMaterialTexts(
        { brand: defaultBrandStore(), chat: liveMaterialChat },
        { formatId: i.formatId, userId: locals.user.id, ...(i.brief ? { brief: i.brief } : {}), ...(i.locale ? { locale: i.locale } : {}) },
      ),
    )
  } catch (err) {
    const refused = await materialFailure({ request, locals }, attempted, err)
    if (refused) return refused
    throw err
  }
}
