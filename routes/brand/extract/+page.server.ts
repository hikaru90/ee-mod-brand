import { randomUUID } from 'node:crypto'
import { pageHost } from 'eigen-sdk/official'
import type { PageServerLoad } from 'eigen-sdk/official/ui/types'
import { requireAdmin } from '../../../auth'
import type { SiteStyle } from '../../../extract/site/types'
import { styleFamilies, styleFontCss } from '../../../server/style-fonts'

/**
 * Get a style from a website or a brand guide. Owner/admin only; an optional ?session=
 * id shows an existing extraction session (a website with the style read from it, or
 * an uploaded brand guide with its suggestions). Brand is a system module (always on), so there is
 * no activation step.
 */
export const load = (async (event) => {
  const user = await requireAdmin(event.locals.user, event)
  const sessionId = event.url.searchParams.get('session')
  if (!sessionId) return { initial: null }

  const result = (await pageHost().run(
    'brand.extract_session_get',
    { sessionId },
    {
      principal: { id: user.id, kind: 'human', roles: ['admin'] },
      requestId: randomUUID(),
    },
  )) as {
    session: {
      id: string
      source: 'url' | 'guide'
      url: string | null
      title: string | null
      status: string
    }
    guide: { filename: string; mime: string; sizeBytes: number } | null
    found: SiteStyle | null
    rounds: Array<{
      round: number
      screenshotB64: string
      candidates: Array<{ label: string; cssVars?: Record<string, string>; error?: string }>
      verdict: { chosen: number | null; note?: string } | null
    }>
  }

  const families = result.found ? styleFamilies(result.found.cssVars) : []
  const fontCss = families.length ? await styleFontCss(families, 'linked') : ''

  const judgedRound = [...result.rounds]
    .reverse()
    .find((r) => r.verdict !== null && r.verdict.chosen !== null)

  return {
    initial: {
      session: result.session,
      guide: result.guide,
      site: result.found
        ? { found: result.found, fontCss, missingFonts: [...new Set(families)].filter((f) => !new RegExp(`font-family:\\s*["']?${f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']?\\s*[;}]`).test(fontCss)) }
        : null,
      screenshotB64: result.rounds[0]?.screenshotB64 ?? '',
      latestRound: result.rounds[result.rounds.length - 1] ?? null,
      judged: judgedRound
        ? {
            round: judgedRound.round,
            chosen: judgedRound.verdict!.chosen!,
            candidate: judgedRound.candidates[judgedRound.verdict!.chosen!] ?? null,
          }
        : null,
    },
  }
}) satisfies PageServerLoad
