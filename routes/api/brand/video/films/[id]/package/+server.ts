import { error } from '@sveltejs/kit'
import { readerLocale } from 'eigen-sdk/official'
import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { liveFilms } from '../../../../../../../server/film'
import { tr } from '../../../../../../../server/say'
import { brandJson } from '../../../../handler'

/** GET: everything a video model needs for the finished film as a ZIP (brand.film_package), as a download. */
export const GET: RequestHandler = async (event) => {
  if (!event.locals.user) error(401, await tr(event, 'brand_sign_in_first'))
  return brandJson(event, `Packing the film ${event.params.id} (Brand › Video)`, async () => {
    const { name, bytes, h264 } = await liveFilms().pack(event.params.id, await readerLocale(event))
    return new Response(bytes as unknown as BodyInit, {
      headers: { 'content-type': 'application/zip', 'x-film-h264': h264 ? '1' : '0', 'content-length': String(bytes.byteLength), 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`, 'cache-control': 'no-store' },
    })
  })
}
