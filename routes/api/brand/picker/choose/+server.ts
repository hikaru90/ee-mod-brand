import { error, redirect } from '@sveltejs/kit'
import { z } from 'zod'
import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { roleOf } from '../../../../../auth'
import { pickerTree } from '../../../../../server/picker'
import { executeBrandTool, parseJsonBody } from '../../handler'
import { tr } from '../../../../../server/say'

/**
 * "Choose this style" (plan/phase-brand-picker.md §3.3): the owner's click makes
 * a final-level picker node the company's active visual set. Owner-only, fail
 * closed — admins and members browse the picker but cannot choose. Not
 * approval-gated: the click is the owner's own human action (D11 precedent);
 * brand.picker_choose re-checks owner + human in the kernel.
 */
const bodySchema = z.object({ nodeId: z.string().min(1) })

export const POST: RequestHandler = async (event) => {
  const user = event.locals.user
  if (!user) redirect(302, '/login')
  if ((await roleOf(user.id)) !== 'owner') error(403, await tr(event, 'brand_picker_owner_only'))
  const body = bodySchema.safeParse(await parseJsonBody(event))
  if (!body.success) error(400, await tr(event, 'brand_field_required', { field: 'nodeId' }))
  const node = pickerTree().get(body.data.nodeId)
  if (!node) error(404, await tr(event, 'brand_style_unknown', { id: body.data.nodeId }))
  if (node.level !== 'variant') error(400, await tr(event, 'brand_picker_not_final', { name: node.name }))
  return executeBrandTool('brand.picker_choose', { nodeId: node.id }, user, ['owner', 'admin'])
}
