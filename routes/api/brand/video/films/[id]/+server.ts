import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { guideRoute, parseJsonBody } from '../../../handler'

/** GET: the film with its versions and renders. PATCH { version, ops }: cut it. DELETE: put it away. */
export const GET: RequestHandler = (event) => guideRoute('brand.film_get', { filmId: event.params.id }, event)
export const PATCH: RequestHandler = async (event) => guideRoute('brand.film_edit', { ...((await parseJsonBody(event)) as object), filmId: event.params.id }, event)
export const DELETE: RequestHandler = (event) => guideRoute('brand.film_delete', { filmId: event.params.id }, event)
