import { redirect } from '@sveltejs/kit'
import { liveDependency, readerLocale } from 'eigen-sdk/official'
import type { PageServerLoad } from 'eigen-sdk/official/ui/types'
import { isAdmin } from '../../../auth'
import { liveDesign } from '../../../server/design'
import { liveFilms } from '../../../server/film'

/**
 * /brand/video: the company's films, cut from its design system, its clips and its sounds. Every member works
 * on them; the sound kit is the brand's and belongs to owner and admins. ?film= opens one (the tools link there).
 */
export const load = (async (event) => {
  // Layout loads finish inside the request before this load may redirect (round 6 X3b).
  await event.parent()
  const { user } = event.locals
  if (!user) redirect(302, '/login')
  event.depends(liveDependency('brand'))
  const [design, service, locale] = [liveDesign(), liveFilms(), await readerLocale(event)]
  const [at, films, files, kit, canEdit] = await Promise.all([design.current(locale), service.list(), service.files(), service.kit(locale), isAdmin(user.id)])
  const selected = event.url.searchParams.get('film')
  const open = films.find((f) => f.id === selected)
  return {
    /** What films are made from (null without a style). */
    design: at ? await design.view(at) : null,
    films,
    files,
    kit: kit.kit,
    renders: await service.renders(films.map((f) => f.id)),
    versions: open ? await service.versions(open.id) : [],
    selected: open?.id ?? null,
    canEdit,
  }
}) satisfies PageServerLoad
