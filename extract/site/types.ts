import { z } from 'zod'
import { designSchema } from '../../design/types'

/**
 * What the extraction reads off a website and what it makes of it. Client-safe: no server import.
 *
 * `SiteMeasure` is what the browser saw (measure.ts): exact values and facts, no judgement. `SiteStyle` is
 * the design system built from it (build.ts), every value one the site really paints.
 */

/** A colour as the page paints it, with where it was seen. */
export type MeasuredColor = {
  hex: string
  /** Painted area in px² outside product pictures. */
  area: number
  places: number
  /** Letters set in it. */
  letters: number
  /** Places inside a product picture or demo (an area the page hides from screen readers). */
  inPictures: number
  samples: string[]
}

export type MeasuredText = {
  family: string
  /** The kind of typeface the site falls back to (serif, sans-serif …). */
  generic: string | null
  mono: boolean
  size: number
  weight: number
  /** Line height as a multiple of the size. */
  line: number
  /** Letter spacing in em. */
  tracking: number
  caps: boolean
  letters: number
  /** The heading level it is used on (1–3); 0 = no heading. */
  heading: number
  color: string
  alpha: number
  sample: string
}

/** A box, button or logo rebuilt from the page: markup with `{{slot}}`s and the rules it is drawn with. */
export type Snippet = {
  html: string
  /** `s0`, `s1` … are the class names in `html`. */
  rules: string[]
  slots: string[]
  /** Finished drawings with colours of their own (a flag): `{{> icon-0}}` in `html`. */
  icons: string[]
  /** Every flat colour in it, as hex. */
  colors: string[]
}

export type MeasuredBox = {
  id: string
  fill: string
  gradient: string | null
  /** The other fills the same kind of box comes in, most used first. */
  otherFills: string[]
  radius: number
  padding: number
  width: number
  height: number
  places: number
  /** It sits in a row or grid of boxes like it. */
  repeated: boolean
  /** It lies inside another coloured box. */
  nested: boolean
  words: string
  links: number
  fields: number
  /** null: too long or too intricate to use again as a part. */
  snippet: Snippet | null
  /** Its title and text alone, without this box's own icon and extras. */
  plain: Snippet | null
  /** The space between boxes like it. */
  gap: number | null
  /** Title and text of the first few of its kind. */
  examples: [string, string][]
}

export type MeasuredSection = { id: string; fill: string; gradient: string | null; glow: string | null; radius: number; height: number; text: string; words: string }

export type MeasuredButton = {
  id: string
  fill: string | null
  text: string
  /** The outline's colour; null without one. */
  line: string | null
  radius: number
  height: number
  padX: number
  size: number
  family: string
  mono: boolean
  weight: number
  tracking: number
  caps: boolean
  places: number
  /** Painted area over all places. */
  area: number
  words: string
}

export type SiteMeasure = {
  title: string
  background: string
  colors: MeasuredColor[]
  texts: MeasuredText[]
  boxes: MeasuredBox[]
  sections: MeasuredSection[]
  buttons: MeasuredButton[]
  /** Words with a coloured ground inside a line of text. */
  marker: { fill: string; text: string; radius: number; words: string } | null
  /** A heading in two colours. */
  twoTone: { first: string; second: string; firstWords: string; secondWords: string } | null
  /** The site's headlines, with the text under each and the colour behind it. */
  says: { headline: string; text: string | null; ground: string }[]
  /** The line that separates things. */
  line: { color: string; width: number } | null
  iconStroke: number | null
  logo: { snippet: Snippet | null; height: number; /** Without a snippet: a picture of it (PNG, base64). */ png: string | null } | null
}

/** The finished result, as the page shows it and as accepting it saves it. */
export const siteStyleSchema = z.object({
  cssVars: z.record(z.string(), z.string()),
  design: designSchema,
  /** Pictures the design uses, by the name it uses (a logo that is no drawing). */
  pictures: z.record(z.string(), z.string()),
  shape: z.object({ corners: z.array(z.number()), inside: z.number().nullable(), between: z.number().nullable(), iconStroke: z.number().nullable() }),
})
export type SiteStyle = z.infer<typeof siteStyleSchema>
