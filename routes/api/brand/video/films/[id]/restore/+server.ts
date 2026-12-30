import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { guideRoute, parseJsonBody } from '../../../../handler'

/** POST { version }: an earlier version becomes the newest one. */
export const POST: RequestHandler = async (event) => guideRoute('brand.film_restore', { ...((await parseJsonBody(event)) as object), filmId: event.params.id }, event)
