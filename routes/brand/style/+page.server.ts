import { redirect } from '@sveltejs/kit'
import type { PageServerLoad } from 'eigen-sdk/official/ui/types'
import { isAdmin } from '../../../auth'
import { previewFontCss } from '../../../server/preview-fonts'
import { defaultBrandStore, type BrandVisualSet } from '../../../store'

/**
 * /brand/style: the company's brand style, used in Material, Social and emails and never on the app itself
 * (owner, 2026-12-22). Every member sees it; owner and admins adapt it, get a new one (Extract) and see the
 * drafts. No style yet is a legit state: the page offers to get one.
 */
export const load = (async ({ locals, parent }) => {
  // Layout loads finish inside the request before this load may redirect (round 6 X3b).
  await parent()
  if (!locals.user) redirect(302, '/login')
  const store = defaultBrandStore()
  const [active, canEdit] = await Promise.all([store.findActiveVisualSet(), isAdmin(locals.user.id)])
  const drafts = canEdit ? (await store.listVisualSets()).filter((set) => set.status === 'draft') : []
  return {
    style: active ? shown(active) : null,
    fontCss: await previewFontCss(active),
    canEdit,
    drafts: drafts.map((d) => ({ id: d.id, name: d.name, updatedAt: d.updatedAt, colors: colorsOf(d) })),
  }
}) satisfies PageServerLoad

const shown = (set: BrandVisualSet) => ({ name: set.name, cssVars: set.cssVars, darkCssVars: set.darkCssVars })

/** The three colours a draft is recognised by in the list. */
const colorsOf = (set: BrandVisualSet) =>
  ['--primary', '--accent', '--background'].flatMap((token) => (set.cssVars[token] ? [set.cssVars[token]] : []))
