import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { guideRoute, parseJsonBody } from '../../handler'

/** PATCH: change a persona, only the given fields. DELETE: take it off the page (kept in the database). */
export const PATCH: RequestHandler = async ({ locals, request, params }) =>
  guideRoute('brand.persona_update', { personaId: params.id, changes: await parseJsonBody({ request, locals }) }, { request, locals })

export const DELETE: RequestHandler = async ({ locals, request, params }) => guideRoute('brand.persona_delete', { personaId: params.id }, { request, locals })
