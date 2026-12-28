import { z } from 'zod'
import { carry, englishOf, type Said } from '../said'

/**
 * The design system (Brand › Design system): what every post, email and print piece the company sends
 * out is made of. Plain data on a visual set: colours with one job each, type sizes, parts (HTML), layouts
 * made of parts, and what the company does and doesn't do. The app itself never wears it.
 *
 * Client-safe: no server import.
 */

const LIMITS = { html: 20_000, css: 60_000, items: 60 } as const

export const designIdSchema = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/, 'lower-case letters, digits and dashes, starting with a letter')
const name = z.string().trim().min(1).max(80)
const use = z.string().trim().max(300).default('')

/** A colour, a gradient or a reference to the style's own token: nothing that could leave a CSS value or load a file. */
const cssValue = z
  .string()
  .trim()
  .min(1)
  .max(300)
  .refine((v) => !/[{};<>]|url\s*\(|@|\/\*/i.test(v), 'a CSS colour, a gradient or var(--primary)')

export const designColorSchema = z
  .object({
    id: designIdSchema,
    name,
    use,
    value: cssValue,
    /** At most this many places on one piece. */
    max: z.number().int().min(1).max(20).optional(),
    /** Only inside these parts. */
    only: z.array(designIdSchema).min(1).max(20).optional(),
  })
  .strict()
export type DesignColor = z.infer<typeof designColorSchema>

export const DESIGN_FONTS = ['display', 'sans', 'mono'] as const
export const designTypeSchema = z
  .object({
    id: designIdSchema,
    name,
    use,
    font: z.enum(DESIGN_FONTS),
    /** Pixels on a 1080 wide canvas. */
    canvas: z.number().min(8).max(400),
    /** Pixels in an email. */
    email: z.number().min(8).max(100),
    lineHeight: z.number().min(0.8).max(2.5),
    /** Letter spacing in em. */
    tracking: z.number().min(-0.2).max(0.5).default(0),
    weight: z.number().int().min(100).max(900).default(400),
  })
  .strict()
export type DesignType = z.infer<typeof designTypeSchema>

export const DESIGN_CHANNELS = ['canvas', 'email'] as const
export type DesignChannel = (typeof DESIGN_CHANNELS)[number]

export const designSlotSchema = z.object({ id: designIdSchema, label: name, sample: z.string().max(600) }).strict()
export type DesignSlot = z.infer<typeof designSlotSchema>

const html = z.string().min(1).max(LIMITS.html).refine((v) => !/<\s*(script|iframe|object|embed|link|meta|base)\b/i.test(v), 'no scripts, frames or linked files')

export const designPartSchema = z
  .object({
    id: designIdSchema,
    name,
    use,
    channel: z.enum(DESIGN_CHANNELS),
    html,
    slots: z.array(designSlotSchema).max(12).default([]),
    /** Every piece carries it (a logo, say). */
    required: z.boolean().optional(),
    /** It brings colours of its own (a flag, a badge), which count only inside it. */
    ownColors: z.boolean().optional(),
  })
  .strict()
export type DesignPart = z.infer<typeof designPartSchema>

export const designLayoutSchema = z.object({ id: designIdSchema, name, use, channel: z.enum(DESIGN_CHANNELS), html, slots: z.array(designSlotSchema).max(20).default([]) }).strict()
export type DesignLayout = z.infer<typeof designLayoutSchema>

export const designRuleSchema = z
  .object({
    id: designIdSchema,
    kind: z.enum(['do', 'dont']),
    text: z.string().trim().min(1).max(300),
    /** What it is about: the words (the decision model checks them) or the look (whoever designs checks it). */
    about: z.enum(['words', 'look']),
    channel: z.enum(DESIGN_CHANNELS).optional(),
    /** A small canvas piece that shows it. */
    example: html.optional(),
  })
  .strict()
export type DesignRule = z.infer<typeof designRuleSchema>

const unique = <T extends { id: string }>(list: T[]) => new Set(list.map((x) => x.id)).size === list.length
const listOf = <S extends z.ZodType<{ id: string }>>(item: S) => z.array(item).max(LIMITS.items).refine(unique, 'each id once')

export const designSchema = z
  .object({
    colors: listOf(designColorSchema).refine((l) => l.length > 0, 'at least one colour'),
    type: listOf(designTypeSchema).refine((l) => l.length > 0, 'at least one text size'),
    /** Free text on a canvas is never smaller (pixels on 1080). */
    minCanvasText: z.number().min(8).max(100),
    /** The CSS the canvas parts are drawn with. */
    css: z
      .string()
      .max(LIMITS.css)
      .refine((v) => !/<\/?style|@import|url\s*\(\s*['"]?\s*(?!asset:)/i.test(v), 'no @import and no files other than asset:<name>'),
    parts: listOf(designPartSchema),
    layouts: listOf(designLayoutSchema),
    rules: listOf(designRuleSchema),
    /** Posts of the library that show how it is done. */
    examples: z.array(z.object({ postId: z.string().uuid(), note: z.string().trim().max(300) }).strict()).max(12).default([]),
    /** Where an email differs from the style's own tokens. */
    email: z.object({ background: cssValue.optional(), cardRadius: z.number().int().min(0).max(60).optional() }).strict().default({}),
    /** How long the movement of a moving post takes. */
    motionSeconds: z.number().min(1).max(20).default(6),
  })
  .strict()
export type Design = z.infer<typeof designSchema>
export type DesignInput = z.input<typeof designSchema>

export type DesignAssetKind = 'font' | 'logo' | 'image'
export type DesignAsset = { id: string; kind: DesignAssetKind; name: string; weight: string | null; style: string | null; mime: string; createdAt: string }
/** The company logo (Settings → Company) under the name every part can use. */
export const COMPANY_LOGO = 'company-logo'

export class DesignError extends Error {
  constructor(
    readonly code: 'not_found' | 'invalid' | 'unavailable' | 'upstream',
    message: string | Said,
    options?: { cause?: unknown },
  ) {
    super(englishOf(message), options)
    carry(this, message)
    this.name = 'DesignError'
  }
}
