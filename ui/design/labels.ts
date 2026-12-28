import { m } from '../m'
import { SOCIAL_FORMATS, type SocialFormatId } from '../../social/types'

const FORMAT: Record<SocialFormatId, () => string> = {
  square: m.brand_social_format_square,
  portrait: m.brand_social_format_portrait,
  story: m.brand_social_format_story,
  landscape: m.brand_social_format_landscape,
}
/** A format's name in the reader's language (SOCIAL_FORMATS' own names stay the tools' English). */
export const formatLabel = (id: SocialFormatId) => FORMAT[id]()
/** The formats as tabs, the feed's portrait first. */
export const formatTabs = () => [...SOCIAL_FORMATS].sort((a, b) => Number(b.id === 'portrait') - Number(a.id === 'portrait')).map((f) => ({ id: f.id, label: formatLabel(f.id), title: f.ratio }))
