import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { guideRoute, parseJsonBody } from '../../handler'

/** POST: a post made from the design system, or one drawn anew (postId). */
export const POST: RequestHandler = async (event) => guideRoute('brand.social_post_design', await parseJsonBody(event), event)
