import type { Locale } from 'eigen-sdk/official'
import { isLlmNotConfigured, isLlmTimeout } from 'eigen-sdk/official'
import type { GuideDecide } from '../../guide/review'
import { carry, englishOf, said, type Said } from '../../said'
import { buildSiteStyle } from './build'
import { decideRoles } from './decide'
import type { SiteMeasure, SiteStyle } from './types'

/** Reading a site's style can't go on, in words for the person who asked. */
export class SiteReadError extends Error {
  constructor(
    readonly code: 'no_ai' | 'ai_slow' | 'not_measured' | 'not_read' | 'not_a_site' | 'closed',
    message: Said,
    options?: { cause?: unknown },
  ) {
    super(englishOf(message), options)
    carry(this, message)
    this.name = 'SiteReadError'
  }
}

export type SiteReadDeps = {
  /** The decision model: which job each colour, button and box has. */
  decide: GuideDecide
  companyName: () => Promise<string>
  hasLogo: () => Promise<boolean>
}

/** A measured website → its design system. The decision model gives the jobs, everything else is measured. */
export async function readSite(deps: SiteReadDeps, input: { measure: SiteMeasure; logoName: string; userId: string; locale: Locale }): Promise<SiteStyle> {
  const [roles, companyName, hasLogo] = await Promise.all([
    decideRoles(deps.decide, input.measure, input.userId).catch((err: unknown) => {
      if (isLlmNotConfigured(err)) throw new SiteReadError('no_ai', said('brand_site_no_ai'), { cause: err })
      if (isLlmTimeout(err)) throw new SiteReadError('ai_slow', said('brand_site_ai_slow'), { cause: err })
      throw err
    }),
    deps.companyName(),
    deps.hasLogo(),
  ])
  return buildSiteStyle({ measure: input.measure, roles, companyName, hasLogo, logoName: input.logoName, locale: input.locale })
}
