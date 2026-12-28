import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { guideRoute, parseJsonBody } from '../handler'

/** POST: add a persona. */
export const POST: RequestHandler = async ({ locals, request }) => guideRoute('brand.persona_create', await parseJsonBody({ request, locals }), { request, locals })
