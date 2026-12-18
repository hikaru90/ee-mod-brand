import { error } from '@sveltejs/kit'
import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { requireAdmin } from '../../../../../auth'
import { executeBrandExtractTool, parseJsonBody } from '../handler'
import { tr } from '../../../../../server/say'

export const GET: RequestHandler = async (event) => {
  error(405, await tr(event, 'brand_method_not_allowed'))
}

export const POST: RequestHandler = async (event) => {
  const user = await requireAdmin(event.locals.user, event)
  const body = await parseJsonBody(event)
  return executeBrandExtractTool('brand.extract_propose', body, user)
}
