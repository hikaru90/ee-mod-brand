import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { requireAdmin } from '../../../../../auth'
import { executeBrandTool } from '../../handler'

/** "Adapt" on Brand › Style: a draft copy of the current style; the page opens it in the editor. */
export const POST: RequestHandler = async (event) => {
  const user = await requireAdmin(event.locals.user, event)
  return executeBrandTool('brand.style_adapt', {}, user)
}
