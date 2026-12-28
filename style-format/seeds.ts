import { z } from 'zod'

/**
 * Canonical style-format seed block (phase-2d V3). One seed block fully
 * determines a design system via expandSeeds — deterministic, no taste left
 * in the expansion. The zod schema is the one contract: SEED_SHAPE_DESCRIPTION,
 * which the extraction prompts embed, is generated from it, so a model is told
 * exactly what its answer is checked against (wish 286e604f). What a field means
 * goes into its .describe(), never into a second copy of the shape.
 */

export const oklchComponentsSchema = z.object({
  l: z.number().min(0, 'lightness must be within 0..1').max(1),
  c: z.number().min(0, 'chroma must be within 0..0.4').max(0.4),
  h: z.number().min(0, 'hue must be within 0..360').max(360),
})

export const chromaCurveSchema = z.enum(['tailwind', 'flat', 'muted'])
export const darkModeStrategySchema = z.enum(['invert-tone', 'm3-scheme'])
export const trackingCurveSchema = z.enum(['negative-on-display', 'neutral', 'positive-on-display'])
export const shapeCharacterSchema = z.enum(['sharp', 'soft', 'pill', 'squircle'])
export const elevationSchema = z.enum(['flat', 'subtle', 'layered'])
export const motionPersonalitySchema = z.enum(['productive', 'expressive'])

const pxPair = z
  .object({ min: z.number().positive(), max: z.number().positive() })
  .refine((v) => v.max >= v.min, { message: 'max must be >= min' })

const cssLength = z
  .string()
  .regex(/^\d*\.?\d+(px|rem|em|%)$/, 'must be a CSS length (px|rem|em|%)')

export const brandSeedsSchema = z.object({
  seedColor: oklchComponentsSchema.describe('Brand color as OKLCH components'),
  neutralTintHue: z.number().min(0).max(360).describe('hue tinting the neutral gray ramp'),
  accentHueShift: z
    .number()
    .nullable()
    .describe('degrees between derived chart hues; null means the fixed 24-degree default'),
  chromaCurve: chromaCurveSchema,
  darkModeStrategy: darkModeStrategySchema,
  fonts: z
    .object({
      fontPrimary: z.string().min(1, 'OFL family name required'),
      fontSecondary: z.string().min(1, 'OFL family name required'),
      fontMono: z.string().min(1, 'OFL family name required'),
    })
    .describe('SIL Open Font License family names only'),
  fluidScale: z.object({
    baseSize: pxPair.describe('body text size in px, plain numbers; max must be >= min'),
    scaleRatio: z
      .object({ min: z.number().gt(1), max: z.number().gt(1) })
      .refine((v) => v.max >= v.min, { message: 'max must be >= min' })
      .describe('modular scale ratio, values > 1; max must be >= min'),
    viewport: pxPair
      .refine((v) => v.max > v.min, { message: 'viewport max must be > min' })
      .describe('fluid clamp viewport range in px, plain numbers; max must be > min'),
    scaleSteps: z.number().int().min(4, '4..8 steps').max(8, '4..8 steps'),
    trackingCurve: trackingCurveSchema,
  }),
  spaceRhythm: z.array(z.number().positive()).min(4, '4..8 multipliers').max(8, '4..8 multipliers'),
  shapeCharacter: shapeCharacterSchema,
  radiusBase: cssLength.describe('CSS length, e.g. "0.5rem"'),
  elevation: elevationSchema,
  motionPersonality: motionPersonalitySchema,
  grain: z.number().min(0).max(1).describe('0 means no grain overlay token'),
  imageryDirection: z
    .object({ style: z.string().min(1) })
    .describe('the look of photos and illustrations in one phrase; leave the whole field out (never null) when nothing shows it')
    .optional(),
})

export type BrandSeeds = z.infer<typeof brandSeedsSchema>

/** JSON Schema of the seed block as a model must write it, embedded verbatim in extraction prompts. */
export const SEED_SHAPE_DESCRIPTION = z.toJSONSchema(brandSeedsSchema, { io: 'input' })
