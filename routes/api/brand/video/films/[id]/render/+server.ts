import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { guideRoute, parseJsonBody } from '../../../../handler'

/** POST { networks }: make the MP4, which lands in Social as a draft. */
export const POST: RequestHandler = async (event) => guideRoute('brand.film_render', { ...((await parseJsonBody(event)) as object), filmId: event.params.id }, event)
