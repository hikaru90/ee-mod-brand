import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { guideRoute, parseJsonBody } from '../../handler'

/** POST: the language model's first draft of a persona, every line a guess; saves nothing. */
export const POST: RequestHandler = async ({ locals, request }) => guideRoute('brand.persona_draft', await parseJsonBody({ request, locals }), { request, locals })
