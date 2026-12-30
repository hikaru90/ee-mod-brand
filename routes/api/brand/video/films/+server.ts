import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { guideRoute, parseJsonBody } from '../../handler'

/** POST: a new film: { name, format } or { name, from } (another film as its template). */
export const POST: RequestHandler = async (event) => guideRoute('brand.film_create', await parseJsonBody(event), event)
