import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { requireAdmin } from '../../../../../auth'
import { executeBrandTool, parseJsonBody } from '../../handler'

/** "Edit" on Brand › Design system: a draft copy of the one in use, or of an earlier version ({ setId }); the page opens it in the editor. */
export const POST: RequestHandler = async (event) => {
  const user = await requireAdmin(event.locals.user, event)
  return executeBrandTool('brand.style_adapt', await parseJsonBody(event), user)
}
