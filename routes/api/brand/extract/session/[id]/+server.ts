import { error } from '@sveltejs/kit'
import { z } from 'zod'
import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { requireAdmin } from '../../../../../../auth'
import { executeBrandExtractTool } from '../../handler'
import { tr } from '../../../../../../server/say'

const sessionIdSchema = z.string().uuid()

export const POST: RequestHandler = async (event) => {
  error(405, await tr(event, 'brand_method_not_allowed'))
}

export const GET: RequestHandler = async (event) => {
  const user = await requireAdmin(event.locals.user, event)
  const sessionId = sessionIdSchema.safeParse(event.params.id)
  if (!sessionId.success) {
    error(400, await tr(event, 'brand_id_not_uuid', { field: 'sessionId' }))
  }
  return executeBrandExtractTool('brand.extract_session_get', { sessionId: sessionId.data }, user)
}
