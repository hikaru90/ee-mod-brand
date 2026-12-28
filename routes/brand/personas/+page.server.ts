import { redirect } from '@sveltejs/kit'
import type { PageServerLoad } from 'eigen-sdk/official/ui/types'
import { isAdmin as isUserAdmin } from '../../../auth'
import { livePersonaStore } from '../../../personas/tools'

/** /brand/personas: who the company's customers are. Every member reads; owner and admins write. ?p= opens one. */
export const load = (async ({ locals, parent, url }) => {
  // Layout loads finish inside the request before this load may redirect (round 6 X3b).
  await parent()
  const user = locals.user
  if (!user) redirect(302, '/login')
  const [personas, canEdit] = await Promise.all([(await livePersonaStore()).list(), isUserAdmin(user.id)])
  return { personas, canEdit, selected: url.searchParams.get('p') }
}) satisfies PageServerLoad
