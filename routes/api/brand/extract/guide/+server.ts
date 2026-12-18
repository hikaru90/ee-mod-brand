import { error } from '@sveltejs/kit'
import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { requireAdmin } from '../../../../../auth'
import { checkGuideUpload, GuideUploadError } from '../../../../../extract/guide'
import { executeBrandExtractTool, guideUploadErrorResponse } from '../handler'
import { forReader, tr } from '../../../../../server/say'

/**
 * Upload a brand guide (multipart, field "file": PDF, PNG, JPEG or WebP) and
 * open an extraction session from it — the alternative to capturing a site.
 * The file is checked here first so a refused upload is answered with its
 * plain sentence before anything is encoded; brand.extract_guide_start checks
 * it again (the tool is also reachable over MCP and the CLI).
 */
export const GET: RequestHandler = async (event) => {
  error(405, await tr(event, 'brand_method_not_allowed'))
}

export const POST: RequestHandler = async (event) => {
  const user = await requireAdmin(event.locals.user, event)
  let form: FormData
  try {
    form = await event.request.formData()
  } catch {
    error(400, await tr(event, 'brand_upload_form'))
  }
  const file = form.get('file')
  if (!(file instanceof File)) error(400, await tr(event, 'brand_upload_choose'))
  const bytes = new Uint8Array(await file.arrayBuffer())
  try {
    checkGuideUpload({ filename: file.name, bytes })
  } catch (err) {
    if (err instanceof GuideUploadError)
      return guideUploadErrorResponse(await forReader(event, err), {
        attempted: 'Uploading a brand guide to extract a style from',
        input: { filename: file.name },
      })
    throw err
  }
  return executeBrandExtractTool(
    'brand.extract_guide_start',
    { filename: file.name, dataB64: Buffer.from(bytes).toString('base64') },
    user,
  )
}
