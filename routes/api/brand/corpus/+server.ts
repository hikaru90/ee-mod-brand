import { error } from '@sveltejs/kit'
import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { requireAdmin } from '../../../../auth'
import { executeBrandTool } from '../handler'
import { tr } from '../../../../server/say'

export const POST: RequestHandler = async (event) => {
  error(405, await tr(event, 'brand_method_not_allowed'))
}

export const GET: RequestHandler = async (event) => {
  const user = await requireAdmin(event.locals.user, event)
  return executeBrandTool('brand.corpus_list', {}, user)
}
