import { redirect } from '@sveltejs/kit'
import { readerLocale } from 'eigen-sdk/official'
import type { PageServerLoad } from 'eigen-sdk/official/ui/types'
import { isAdmin } from '../../../auth'
import { liveDesign } from '../../../server/design'
import { defaultBrandStore, type BrandVisualSet } from '../../../store'

/**
 * /brand/style: the company's design system, what its posts, emails and print pieces are made of (never the
 * app itself: owner, 2026-12-22). Every member sees it; owner and admins change it as a draft, get a new one
 * (Extract) and see the drafts and earlier versions. None yet is a legit state: the page offers to start one.
 */
export const load = (async (event) => {
  // Layout loads finish inside the request before this load may redirect (round 6 X3b).
  await event.parent()
  const { user } = event.locals
  if (!user) redirect(302, '/login')
  const service = liveDesign()
  const [at, canEdit] = await Promise.all([service.current(await readerLocale(event)), isAdmin(user.id)])
  const sets = canEdit ? await defaultBrandStore().listVisualSets() : []
  return {
    view: at ? await service.view(at) : null,
    canEdit,
    drafts: sets.filter((s) => s.status === 'draft').map(listed),
    earlier: sets.filter((s) => s.status === 'retired').map(listed),
  }
}) satisfies PageServerLoad

/** A version as the list shows it, recognised by three of its colours. */
const listed = (set: BrandVisualSet) => ({
  id: set.id,
  name: set.name,
  updatedAt: set.updatedAt,
  colors: ['--primary', '--accent', '--background'].flatMap((token) => (set.cssVars[token] ? [set.cssVars[token]] : [])),
})
