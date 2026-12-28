import type { PersonaRelation } from '../../../personas/types'
import { m } from '../../../ui/m'

/** What a persona is to the company, in the page's language. */
export const relationLabel = (relation: PersonaRelation): string =>
  relation === 'buys_first' ? m.brand_persona_buys_first() : relation === 'buys_later' ? m.brand_persona_buys_later() : m.brand_persona_opens_doors()
