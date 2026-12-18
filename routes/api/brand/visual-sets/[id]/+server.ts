import { error } from '@sveltejs/kit'
import { z } from 'zod'
import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { requireAdmin } from '../../../../../auth'
import { executeBrandTool } from '../../handler'
import { tr } from '../../../../../server/say'

const setIdSchema = z.string().uuid()

export const POST: RequestHandler = async (event) => {
  error(405, await tr(event, 'brand_method_not_allowed'))
}

export const GET: RequestHandler = async (event) => {
  const user = await requireAdmin(event.locals.user, event)
  const setId = setIdSchema.safeParse(event.params.id)
  if (!setId.success) {
    error(400, await tr(event, 'brand_id_not_uuid', { field: 'setId' }))
  }
  return executeBrandTool('brand.visual_set_get', { setId: setId.data }, user)
}
