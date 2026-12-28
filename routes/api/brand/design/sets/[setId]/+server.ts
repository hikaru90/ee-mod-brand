import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { guideRoute, parseJsonBody } from '../../../handler'

/** POST: change a draft design system (colours, text sizes, parts, layouts, rules). */
export const POST: RequestHandler = async (event) => {
  const body = await parseJsonBody(event)
  return guideRoute('brand.design_save', { ...(typeof body === 'object' && body !== null ? body : {}), setId: event.params.setId }, event)
}
