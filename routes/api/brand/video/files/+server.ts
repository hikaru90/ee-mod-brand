import { error, json } from '@sveltejs/kit'
import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { z } from 'zod'
import { designIdSchema } from '../../../../../design/types'
import { FILM_FILE_KINDS } from '../../../../../film/types'
import { liveFilms } from '../../../../../server/film'
import { tr } from '../../../../../server/say'
import { brandJson } from '../../handler'

const fields = z.object({ kind: z.enum(FILM_FILE_KINDS), name: designIdSchema, source: z.string().trim().min(1).max(300) }).strict()
const bytesOf = async (v: FormDataEntryValue | null) => (v instanceof Blob ? new Uint8Array(await v.arrayBuffer()) : null)

/** POST multipart: a file for the film library (brand.film_file_add): kind, name, source, `file`, and `sound` when the page took it out already. */
export const POST: RequestHandler = async (event) => {
  const user = event.locals.user
  if (!user) error(401, await tr(event, 'brand_sign_in_first'))
  return brandJson(event, 'Adding a file to the film library (Brand › Video)', async () => {
    const form = await event.request.formData()
    const about = fields.parse({ kind: form.get('kind'), name: form.get('name'), source: form.get('source') })
    return json(await liveFilms().addFile({ ...about, bytes: await bytesOf(form.get('file')), sound: await bytesOf(form.get('sound')) }, user.id))
  })
}
