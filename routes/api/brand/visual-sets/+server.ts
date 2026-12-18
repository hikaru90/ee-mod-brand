import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { requireAdmin } from '../../../../auth'
import { executeBrandTool, parseJsonBody } from '../handler'

export const GET: RequestHandler = async (event) => {
  const user = await requireAdmin(event.locals.user, event)
  return executeBrandTool('brand.visual_set_list', {}, user)
}

export const POST: RequestHandler = async (event) => {
  const user = await requireAdmin(event.locals.user, event)
  const body = await parseJsonBody(event)
  return executeBrandTool('brand.visual_set_create', body, user)
}
