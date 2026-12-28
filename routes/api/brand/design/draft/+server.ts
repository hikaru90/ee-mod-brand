import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { guideRoute, parseJsonBody } from '../../handler'

/** POST: a design system to start from, for a company without a style. */
export const POST: RequestHandler = async (event) => guideRoute('brand.design_draft', await parseJsonBody(event), event)
