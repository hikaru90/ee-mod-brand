import { error } from '@sveltejs/kit'
import { z } from 'zod'
import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { requireAdmin } from '../../../../../../auth'
import { tr } from '../../../../../../server/say'
import { executeBrandTool } from '../../../handler'

/** "Use as our style" in the editor: the draft becomes the style of Material, Social and emails. */
export const POST: RequestHandler = async (event) => {
  const user = await requireAdmin(event.locals.user, event)
  const setId = z.string().uuid().safeParse(event.params.id)
  if (!setId.success) error(400, await tr(event, 'brand_id_not_uuid', { field: 'setId' }))
  return executeBrandTool('brand.style_use', { setId: setId.data }, user)
}
