import { error } from '@sveltejs/kit'
import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { liveFilms } from '../../../../../../server/film'
import { tr } from '../../../../../../server/say'
import { brandJson, guideRoute } from '../../../handler'

/** GET: the picture or clip (in pieces, as a player asks for it), or its sound (?sound=1). DELETE: take it out of the library. */
export const GET: RequestHandler = async (event) => {
  if (!event.locals.user) error(401, await tr(event, 'brand_sign_in_first'))
  return brandJson(event, `Reading the film file ${event.params.id} (Brand › Video)`, async () => {
    const file = await liveFilms().read(event.params.id, event.url.searchParams.get('sound') === '1' ? 'sound' : 'picture')
    if (!file) error(404, await tr(event, 'brand_film_file_gone'))
    const total = file.bytes.byteLength
    const asked = /^bytes=(\d+)-(\d*)$/.exec(event.request.headers.get('range') ?? '')
    const from = asked ? Number(asked[1]) : 0
    const to = Math.min(total - 1, asked?.[2] ? Number(asked[2]) : total - 1)
    if (from > to) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${total}` } })
    return new Response(file.bytes.subarray(from, to + 1) as unknown as BodyInit, {
      status: asked ? 206 : 200,
      headers: {
        'content-type': file.mime,
        'content-length': String(to - from + 1),
        'accept-ranges': 'bytes',
        ...(asked ? { 'content-range': `bytes ${from}-${to}/${total}` } : {}),
        // The address names the file's age too (?v=): the same name with new bytes is a new address.
        'cache-control': 'private, max-age=86400, immutable',
        'x-content-type-options': 'nosniff',
      },
    })
  })
}
export const DELETE: RequestHandler = (event) => guideRoute('brand.film_file_remove', { fileId: event.params.id }, event)
