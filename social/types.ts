import { carry, englishOf, type Said } from '../said'
import { z } from 'zod'
import { slideSchema } from '../design/slides'

/**
 * Brand › Social (Contribute 6ff283ef): a library of social media posts in the
 * company's style. A post is either a branded graphic — drawn live from the
 * active visual set at a social aspect ratio, the copy kept as data — or media
 * the person uploaded (images for a single post or a carousel, or one video).
 * Each post carries one caption per target network, a status and an optional
 * planned day. Nothing is posted to the networks from here (not connected yet).
 */

export const SOCIAL_NETWORKS = ['instagram', 'linkedin', 'facebook', 'x', 'tiktok', 'reddit'] as const
export type SocialNetwork = (typeof SOCIAL_NETWORKS)[number]

export const SOCIAL_NETWORK_LABELS: Record<SocialNetwork, string> = {
  instagram: 'Instagram',
  linkedin: 'LinkedIn',
  facebook: 'Facebook',
  x: 'X',
  tiktok: 'TikTok',
  reddit: 'Reddit',
}

export const SOCIAL_STATUSES = ['draft', 'ready', 'posted'] as const
export type SocialPostStatus = (typeof SOCIAL_STATUSES)[number]

export const SOCIAL_STATUS_LABELS: Record<SocialPostStatus, string> = {
  draft: 'Draft',
  ready: 'Ready',
  posted: 'Posted',
}

/**
 * The status dot's colour (owner wish d521224c), in the contacts' stage tones
 * (records TONE: green #3d9a5b, yellow #c9a227): ready light green, posted
 * dark green, draft yellow.
 */
export const SOCIAL_STATUS_TONE: Record<SocialPostStatus, string> = {
  draft: '#c9a227',
  ready: '#7cc08f',
  posted: '#2e6b43',
}

/** The social aspect ratios a branded graphic is drawn at (pixels of the exported PNG). `promptName` is the
 * format's English name in the caption prompt (the AI's input, never shown; the page names it from the catalog). */
export const SOCIAL_FORMATS = [
  { id: 'square', promptName: 'Square', ratio: '1:1', width: 1080, height: 1080 },
  { id: 'portrait', promptName: 'Portrait', ratio: '4:5', width: 1080, height: 1350 },
  { id: 'story', promptName: 'Story / Reel', ratio: '9:16', width: 1080, height: 1920 },
  { id: 'landscape', promptName: 'Link / landscape', ratio: '1.91:1', width: 1200, height: 628 },
] as const
export type SocialFormatId = (typeof SOCIAL_FORMATS)[number]['id']
export type SocialFormat = (typeof SOCIAL_FORMATS)[number]

export function socialFormat(id: SocialFormatId): SocialFormat {
  const format = SOCIAL_FORMATS.find((f) => f.id === id)
  if (!format) throw new Error(`unknown social format: ${id}`)
  return format
}

const formatIds = SOCIAL_FORMATS.map((f) => f.id) as [SocialFormatId, ...SocialFormatId[]]

/** Upload limits: images for a post or a carousel (Instagram/LinkedIn allow up to 10), or exactly one video. */
export const SOCIAL_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const
export const SOCIAL_VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'] as const
export const SOCIAL_MAX_IMAGES = 10
/** A document post (LinkedIn's PDF carousel): exactly one PDF, each page a slide. */
export const SOCIAL_DOCUMENT_TYPES = ['application/pdf'] as const

export const CAPTION_MAX = 3000
export const TITLE_MAX = 120
/** A subreddit's name (Reddit: 2–21 letters, digits, underscores), stored without the r/ prefix. */
export const SUBREDDIT_MAX = 21

/** The networks' own caption limits (characters), capped at what a post stores. */
export const NETWORK_CAPTION_LIMITS: Record<SocialNetwork, number> = {
  instagram: 2200,
  linkedin: CAPTION_MAX,
  facebook: CAPTION_MAX,
  x: 280,
  tiktok: 2200,
  reddit: CAPTION_MAX,
}

export const socialNetworkSchema = z.enum(SOCIAL_NETWORKS)
export const socialStatusSchema = z.enum(SOCIAL_STATUSES)
export const socialFormatSchema = z.enum(formatIds)

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'a day as YYYY-MM-DD')

/** The subreddit a Reddit post went (or goes) to; "r/" is taken off. Only a post targeting reddit carries one. */
export const subredditSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/^\/?r\//i, ''))
  .pipe(z.string().regex(/^[A-Za-z0-9_]{2,21}$/, 'a subreddit name (letters, digits, underscores; without r/)'))

export const socialGraphicSchema = z
  .object({
    headline: z.string().trim().min(1).max(120),
    body: z.string().trim().max(400).default(''),
    cta: z.string().trim().max(40).default(''),
    mode: z.enum(['light', 'dark']).default('light'),
  })
  .strict()
export type SocialGraphic = z.infer<typeof socialGraphicSchema>

/** What a designed post is made from (Brand › Design system): its files are the rendering of this. */
export const socialDesignSchema = z
  .object({
    format: socialFormatSchema,
    slides: z.array(slideSchema).min(1).max(SOCIAL_MAX_IMAGES),
    /** One moving picture (an MP4) instead of a still one. */
    motion: z.boolean().default(false),
    /** What the last check found; an assistant can't mark the post ready while something breaks a rule. */
    problems: z.array(z.object({ slide: z.number().int(), rule: z.string(), text: z.string() }).strict()).default([]),
    /** false: the decision model did not answer, so the rules about words are unchecked. */
    wordsChecked: z.boolean().default(true),
  })
  .strict()
export type SocialDesign = z.infer<typeof socialDesignSchema>

const networksSchema = z
  .array(socialNetworkSchema)
  .min(1, 'pick at least one network')
  .refine((n) => new Set(n).size === n.length, 'each network once')

/** One caption per network; only networks the post targets may carry one. */
export const socialCaptionsSchema = z.partialRecord(socialNetworkSchema, z.string().max(CAPTION_MAX))
export type SocialCaptions = z.infer<typeof socialCaptionsSchema>

function captionsMatchNetworks(v: { networks?: SocialNetwork[]; captions?: SocialCaptions }) {
  if (!v.networks || !v.captions) return true
  return Object.keys(v.captions).every((n) => v.networks!.includes(n as SocialNetwork))
}

function subredditMatchesNetworks(v: { networks?: SocialNetwork[]; subreddit?: string | null }) {
  if (!v.networks || !v.subreddit) return true
  return v.networks.includes('reddit')
}

export const createGraphicPostInputSchema = z
  .object({
    title: z.string().trim().min(1).max(TITLE_MAX),
    format: socialFormatSchema,
    graphic: socialGraphicSchema,
    networks: networksSchema,
    captions: socialCaptionsSchema.default({}),
    status: socialStatusSchema.default('draft'),
    /** The post's date: planned, or the day it was published (owner wish f841cf30). */
    plannedFor: day.nullable().default(null),
    subreddit: subredditSchema.nullable().default(null),
  })
  .strict()
  .refine(captionsMatchNetworks, { message: 'a caption for a network the post does not target', path: ['captions'] })
  .refine(subredditMatchesNetworks, { message: 'a subreddit on a post that does not target reddit', path: ['subreddit'] })
export type CreateGraphicPostInput = z.input<typeof createGraphicPostInputSchema>

export const uploadPostFieldsSchema = z
  .object({
    title: z.string().trim().min(1).max(TITLE_MAX),
    networks: networksSchema,
    captions: socialCaptionsSchema.default({}),
    status: socialStatusSchema.default('draft'),
    /** The post's date: planned, or the day it was published (owner wish f841cf30). */
    plannedFor: day.nullable().default(null),
    subreddit: subredditSchema.nullable().default(null),
  })
  .strict()
  .refine(captionsMatchNetworks, { message: 'a caption for a network the post does not target', path: ['captions'] })
  .refine(subredditMatchesNetworks, { message: 'a subreddit on a post that does not target reddit', path: ['subreddit'] })
export type UploadPostFields = z.input<typeof uploadPostFieldsSchema>

export const updatePostInputSchema = z
  .object({
    postId: z.string().uuid(),
    title: z.string().trim().min(1).max(TITLE_MAX).optional(),
    format: socialFormatSchema.optional(),
    graphic: socialGraphicSchema.optional(),
    networks: networksSchema.optional(),
    /** Replaces the whole caption map. */
    captions: socialCaptionsSchema.optional(),
    status: socialStatusSchema.optional(),
    plannedFor: day.nullable().optional(),
    /** The Reddit post's subreddit (null clears it); only on a post that targets reddit. */
    subreddit: subredditSchema.nullable().optional(),
  })
  .strict()
export type UpdatePostInput = z.input<typeof updatePostInputSchema>

export type SocialMedia = {
  id: string
  postId: string
  position: number
  name: string
  mime: string
  size: number
  sha256: string
}

export type SocialPost = {
  id: string
  title: string
  source: 'graphic' | 'upload'
  /** Graphic posts: the aspect ratio they are drawn at. Uploads: null (the files keep their own size). */
  format: SocialFormatId | null
  graphic: SocialGraphic | null
  /** Set when the post was made from the design system; its files are then drawn from this. */
  design: SocialDesign | null
  networks: SocialNetwork[]
  captions: SocialCaptions
  status: SocialPostStatus
  /** The post's date (YYYY-MM-DD): planned, or the day it went out. Shown as "Date". */
  plannedFor: string | null
  /** Reddit only: the subreddit it was (or is to be) posted in, without r/. */
  subreddit: string | null
  /** Uploaded posts: their files in order (may be none: a text-only post, owner wish f841cf30). */
  media: SocialMedia[]
  createdBy: string
  createdByKind: 'user' | 'agent'
  createdAt: string
  updatedAt: string
}

export type SocialActor = { kind: 'user'; userId: string } | { kind: 'agent'; id: string }

export class SocialPostError extends Error {
  constructor(
    readonly code: 'not_found' | 'invalid' | 'unavailable' | 'upstream',
    message: string | Said,
    options?: { cause?: unknown },
  ) {
    super(englishOf(message), options)
    carry(this, message)
    this.name = 'SocialPostError'
  }
}

/**
 * The library's order (owner wish 1d16e342, replacing 3b58af09's earliest-first):
 * newest first, whatever the status. A post's order key is defined as its date
 * (plannedFor) when it has one, else the day it was created (UTC) — the key is
 * `plannedFor ?? createdAt's day`, a definition, not a fallback. Same key:
 * newest-created first. The tab, the route and brand.social_post_list all use
 * this order (the DB store sorts the same in SQL:
 * coalesce(planned_for, (created_at at time zone 'UTC')::date) DESC, created_at DESC).
 */
export function socialPostOrderKey(p: Pick<SocialPost, 'plannedFor' | 'createdAt'>): string {
  return p.plannedFor ?? p.createdAt.slice(0, 10)
}

export function compareSocialPosts(
  a: Pick<SocialPost, 'plannedFor' | 'createdAt'>,
  b: Pick<SocialPost, 'plannedFor' | 'createdAt'>,
): number {
  const ka = socialPostOrderKey(a)
  const kb = socialPostOrderKey(b)
  if (ka !== kb) return ka < kb ? 1 : -1
  return b.createdAt.localeCompare(a.createdAt)
}

/** One slot of an uploaded post's files: keep an existing file (by id) or add newly stored bytes. */
export type MediaSlot = { keep: string } | { add: { name: string; mime: string; size: number; sha256: string } }
