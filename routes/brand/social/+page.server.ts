import { redirect } from '@sveltejs/kit'
import { readerLocale } from 'eigen-sdk/official'
import type { PageServerLoad } from 'eigen-sdk/official/ui/types'
import { defaultSocialPostStore } from '../../../social/store'
import { liveDesign } from '../../../server/design'
import { previewFontCss } from '../../../server/preview-fonts'
import { defaultBrandStore } from '../../../store'

/**
 * /brand/social: the company's social posts (Contribute 6ff283ef). Any
 * signed-in member works on them. Graphics are drawn from the ACTIVE visual
 * set (none is a legit state: the tab says so); the active brand voices'
 * locales pick the caption language when there are several. ?post= opens one
 * (the assistant's tools link there); ?layout= starts one from a layout
 * (Brand › Design system links there). Store failures propagate loud.
 */
export const load = (async (event) => {
  const { locals, url, parent } = event
  // Layout loads finish inside the request before this load may redirect (round 6 X3b).
  await parent()
  if (!locals.user) throw redirect(302, '/login')
  const brand = defaultBrandStore()
  const [active, voices, posts] = await Promise.all([
    brand.findActiveVisualSet(),
    brand.listSets({ status: 'active' }),
    defaultSocialPostStore().list(),
  ])
  const design = liveDesign()
  return {
    /** The design system posts are made from (null without a style). */
    design: active ? await design.view(await design.designOf(active, await readerLocale(event))) : null,
    layout: url.searchParams.get('layout'),
    fontCss: await previewFontCss(active),
    style: active ? { id: active.id, name: active.name, cssVars: active.cssVars, darkCssVars: active.darkCssVars } : null,
    activeLocales: voices.map((v) => v.locale).sort(),
    posts,
    selected: url.searchParams.get('post'),
  }
}) satisfies PageServerLoad
