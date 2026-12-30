import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { guideRoute, parseJsonBody } from '../../handler'

/** PATCH: change the company's sound kit (owner and admins). */
export const PATCH: RequestHandler = async (event) => guideRoute('brand.sound_save', await parseJsonBody(event), event)
