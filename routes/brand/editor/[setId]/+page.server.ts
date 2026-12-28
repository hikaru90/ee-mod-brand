import { randomUUID } from 'node:crypto'
import { error, redirect } from '@sveltejs/kit'
import { z } from 'zod'
import { pageHost, readerLocale } from 'eigen-sdk/official'
import type { PageServerLoad } from 'eigen-sdk/official/ui/types'
import { requireAdmin } from '../../../../auth'
import { defaultDesignAssetStore } from '../../../../design/assets'
import { liveDesign } from '../../../../server/design'
import { tr } from '../../../../server/say'

/**
 * The editor of a draft: its design system, and its colours and fonts. Owner/admin only: loads one visual
 * set (draft expected — writes are draft-only) through the kernel registry,
 * the same path MCP uses. All edits go through
 * POST /api/brand/visual-sets/[id]/update -> brand.visual_set_update.
 */
export const load = (async (event) => {
  const user = await requireAdmin(event.locals.user, event)
  const setId = z.string().uuid().safeParse(event.params.setId)
  if (!setId.success) {
    // A malformed id names no set: the same plain 404 as an unknown one.
    error(404, await tr(event, 'brand_visual_set_missing'))
  }
  const set = (await pageHost().run(
    'brand.visual_set_get',
    { setId: setId.data },
    {
      principal: { id: user.id, kind: 'human' as const, roles: ['admin'] },
      requestId: randomUUID(),
    },
  )) as {
    id: string
    status: string
    name: string
    seeds: Record<string, unknown> | null
    cssVars: Record<string, string>
    darkCssVars: Record<string, string> | null
    pins: Record<string, string>
  } | null

  if (!set) {
    error(404, await tr(event, 'brand_visual_set_missing'))
  }
  // Only a draft can be changed: the style in use is adapted from its own page.
  if (set.status !== 'draft') redirect(302, '/brand/style')
  const service = liveDesign()
  const at = await service.required(await readerLocale(event), set.id)
  const [view, files] = await Promise.all([service.view(at), defaultDesignAssetStore().list()])
  return { set, view, files, fontCss: view.fontCss }
}) satisfies PageServerLoad
