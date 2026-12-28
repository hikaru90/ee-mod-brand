import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { guideRoute, parseJsonBody } from '../../handler'

/** POST: a font, logo or picture for the design system (owner or admin, checked by the tool). */
export const POST: RequestHandler = async (event) => guideRoute('brand.design_asset_add', await parseJsonBody(event), event)
