import sharp from 'sharp'
import { z } from 'zod'
import { actsAsMember, isDirectHuman, toolError, toolLocale, type Locale, type ToolContext, type ToolDescriptor } from 'eigen-sdk/official'
import { guidelineMarkdown } from '../guide/text'
import type { GuideStore } from '../guide/store'
import { SocialPostError, SOCIAL_FORMATS, SOCIAL_NETWORKS, socialCaptionsSchema, socialDesignSchema, socialFormat, socialFormatSchema, socialNetworkSchema, socialStatusSchema, updatePostInputSchema, uploadPostFieldsSchema, type SocialActor, type SocialPost } from '../social/types'
import type { SoundKit } from '../film/types'
import type { SocialMediaService, UploadFile } from '../social/media'
import type { SocialPostStore } from '../social/store'
import { materialFileName } from '../material/export'
import { said, saying, type Said } from '../said'
import { defaultBrandStore, type BrandStore, type BrandVisualSet } from '../store'
import { assetAddSchema, assetUrl, defaultDesignAssetStore, readAsset, type DesignAssetStore } from './assets'
import { PLAIN_TOKENS } from './base'
import { assetsIn } from './document'
import { assertDrawable, emailSection, emailStart } from './expand'
import type { Current, DesignService } from './service'
import { slideSchema } from './slides'
import {
  COMPANY_LOGO,
  DesignError,
  designColorSchema,
  designIdSchema,
  designLayoutSchema,
  designPartSchema,
  designRuleSchema,
  designSchema,
  designTypeSchema,
  type Design,
} from './types'

/**
 * The design system for whoever designs for the company: a person on the page, the company's assistant, or
 * another assistant connected over MCP. Reading, drawing and checking are open to every member; changing it
 * is for owners and admins (an assistant may write drafts for them); putting a draft into use stays a
 * person's click (brand.style_use, brand.visual_set_activate).
 */

export type BrandDesignToolDeps = {
  store?: BrandStore
  service?: () => DesignService | Promise<DesignService>
  assets?: DesignAssetStore
  guides?: () => Promise<Pick<GuideStore, 'open'>>
  posts?: () => SocialPostStore | Promise<SocialPostStore>
  media?: () => Promise<SocialMediaService>
  sounds?: () => Promise<SoundKit>
}

const HOW_FILMS = 'A film (Brand › Video) is cut from these layouts and parts, and each movement makes one of `sounds`: start with brand.film_create, look and listen with brand.film_look.'

const FORMATS = SOCIAL_FORMATS.map((f) => `${f.id} (${f.ratio}, ${f.width}×${f.height})`).join(', ')
const slides = z.array(slideSchema).min(1).max(10)

const getInput = z.object({ for: z.enum(['post', 'email', 'print']).default('post'), setId: z.string().uuid().optional() }).strict()
const renderInput = z.object({ slides, format: socialFormatSchema.default('portrait'), setId: z.string().uuid().optional() }).strict()
const draftInput = z.object({ name: z.string().trim().min(1).max(120), cssVars: z.record(z.string().regex(/^--[a-z0-9-]+$/), z.string().min(1).max(300)).optional() }).strict()
const saveInput = z
  .object({
    setId: z.string().uuid(),
    colors: z.array(designColorSchema).optional(),
    type: z.array(designTypeSchema).optional(),
    parts: z.array(designPartSchema).optional(),
    layouts: z.array(designLayoutSchema).optional(),
    rules: z.array(designRuleSchema).optional(),
    css: designSchema.shape.css.optional(),
    minCanvasText: designSchema.shape.minCanvasText.optional(),
    motionSeconds: z.number().min(1).max(20).optional(),
    email: designSchema.shape.email.optional(),
    examples: designSchema.shape.examples.optional(),
    remove: z
      .object({ colors: z.array(designIdSchema), type: z.array(designIdSchema), parts: z.array(designIdSchema), layouts: z.array(designIdSchema), rules: z.array(designIdSchema) })
      .partial()
      .strict()
      .optional(),
  })
  .strict()
const assetIdInput = z.object({ assetId: z.string().uuid() }).strict()
/** A logo or picture by its name, a font by its file's id. A check, not a pattern in the schema: the contract reads a changed pattern as narrowed. */
const assetNameInput = z.object({ name: z.string().refine((v) => /^[a-z0-9][a-z0-9-]{0,39}$/.test(v), 'a name in lower-case letters, digits and dashes, or a font file’s id') }).strict()
const postInput = z
  .object({
    postId: z.string().uuid().optional(),
    title: z.string().optional(),
    networks: z.array(socialNetworkSchema).optional(),
    captions: socialCaptionsSchema.optional(),
    status: socialStatusSchema.optional(),
    plannedFor: z.string().nullable().optional(),
    format: socialFormatSchema,
    slides,
    motion: z.boolean().default(false),
  })
  .strict()

const refuse = (code: 'invalid_input' | 'permission_denied', s: Said) => saying((text) => toolError(code, text), s)

/** A new list of the design system with these items put in by id (a new one goes to the end). */
function upsert<T extends { id: string }>(list: T[], items: T[] = [], gone: string[] = []): T[] {
  const kept = list.filter((x) => !gone.includes(x.id)).map((x) => items.find((i) => i.id === x.id) ?? x)
  return [...kept, ...items.filter((i) => !kept.some((x) => x.id === i.id))]
}

const HOW = {
  post: 'Put a piece together from `layouts` first: { layout, slots }. Only when none fits, write your own HTML for the inside of the canvas from `parts` ({{> part slot="words"}}), the `.t-<id>` text classes and var(--ds-<id>) colours; one unit is calc(N * var(--u)), a pixel on a 1080 wide canvas. Use no other colour, font or file. Look at it with brand.design_render, fix what `check` names, compare it with `look_yourself` and `voice`, then hand it over with brand.social_post_design: it waits as a draft and a person decides when it goes out.',
  email: 'Build the email in the email studio: its library (email.template_sections) holds these same parts, and a new email starts from this design. Write in `voice` and keep to `rules`. Emails stand still.',
  print: 'Print pieces are made with brand.material_export in these colours and fonts. Write in `voice` and keep to `rules`.',
} as const

export function createBrandDesignTools(deps: BrandDesignToolDeps = {}): ToolDescriptor[] {
  const store = () => deps.store ?? defaultBrandStore()
  const service = async () => (deps.service ? deps.service() : (await import('../server/design')).liveDesign())
  const assets = () => deps.assets ?? defaultDesignAssetStore()
  const guides = deps.guides ?? (async () => (await import('../guide/tools')).liveGuideStore())
  const posts = async () => (deps.posts ? deps.posts() : (await import('../social/store')).defaultSocialPostStore())
  const media = async () => (deps.media ? deps.media() : (await import('../server/social')).liveSocial().media())
  const sounds = deps.sounds ?? (async () => (await (await import('../film/store')).defaultFilmStore().kit()).kit)
  const open = { roles: ['admin', 'member', 'agent'] }
  const admin = { roles: ['admin'] }

  /** Domain errors as the refusals every caller understands. */
  async function refusing<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run()
    } catch (err) {
      const carried = err instanceof DesignError ? (err as DesignError & { said?: Said }).said : undefined
      if (carried && (err as DesignError).code !== 'upstream') throw refuse('invalid_input', carried)
      throw err
    }
  }

  async function drafted(setId: string, locale: Locale): Promise<{ set: BrandVisualSet; at: Current }> {
    const at = await (await service()).required(locale, setId)
    if (at.set.status !== 'draft') throw refuse('invalid_input', said('brand_ds_not_draft'))
    return { set: at.set, at }
  }

  /** A picture small enough to look at in a conversation (`image`: the core hands it on as a picture). */
  async function toLookAt(bytes: Uint8Array): Promise<{ mime: string; dataB64: string }> {
    const jpeg = await sharp(bytes).flatten({ background: '#ffffff' }).resize({ width: 900, height: 1200, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer()
    return { mime: 'image/jpeg', dataB64: jpeg.toString('base64') }
  }

  async function sideBySide(pictures: { bytes: Uint8Array }[]): Promise<Uint8Array> {
    if (pictures.length === 1) return pictures[0]!.bytes
    const height = 640
    const small = await Promise.all(pictures.map(async (p) => sharp(p.bytes).resize({ height }).png().toBuffer({ resolveWithObject: true })))
    let left = 0
    const placed = small.map(({ data, info }) => {
      const at = { input: data, top: 0, left }
      left += info.width + 24
      return at
    })
    return new Uint8Array(await sharp({ create: { width: left - 24, height, channels: 3, background: '#d4d4d4' } }).composite(placed).png().toBuffer())
  }

  return [
    {
      name: 'brand.design_get',
      module: 'brand',
      summary: `The company's design system: call this first whenever you design or write anything the company sends out (a social media post, a story, a carousel, an email, a flyer), then keep to it. for: post (default) | email | print. Returns in one answer how to use it (\`how\`), the colours with their one job each, text sizes, for posts the parts and layouts (HTML with {{slots}}) and the CSS they are drawn with, for emails the email studio's sections and what a new email starts with, what the company always and never does (\`rules\`), its voice (\`voice\`: the brand guideline as Markdown), fonts, pictures and example posts. Posts: ${FORMATS}. setId reads a draft or an earlier version instead of the one in use.`,
      auditClass: 'read',
      inputSchema: getInput,
      permission: open,
      handler: (ctx, input) =>
        refusing(async () => {
          const i = getInput.parse(input)
          const locale = await toolLocale(ctx)
          const design = await service()
          const [at, guide, files] = await Promise.all([design.required(locale, i.setId), guides().then((g) => g.open()), assets().list()])
          const channel = i.for === 'email' ? 'email' : 'canvas'
          const d = at.design
          const inChannel = (x: { channel?: string }) => x.channel === undefined || x.channel === channel
          const { fontFamilies } = await import('eigen-sdk/official/brand-theme')
          const fontOf = (token: string) => (at.set.cssVars[token] ? (fontFamilies(at.set.cssVars[token]!)[0] ?? null) : null)
          return {
            name: at.set.name,
            setId: at.set.id,
            status: at.set.status,
            for: i.for,
            how: HOW[i.for],
            ...(at.own ? {} : { note: 'Nobody has written a design system yet: this one follows from the colours and fonts of the style.' }),
            ...(i.for === 'post' ? { formats: SOCIAL_FORMATS.map(({ id, ratio, width, height }) => ({ id, ratio, width, height })), min_text_px: d.minCanvasText, motion_seconds: d.motionSeconds } : {}),
            colors: d.colors,
            type: d.type,
            fonts: { headlines: fontOf('--font-display') ?? fontOf('--font-sans'), text: fontOf('--font-sans'), mono: fontOf('--font-mono') },
            ...(i.for === 'post' ? { parts: d.parts.filter(inChannel), layouts: d.layouts.filter(inChannel), css: d.css } : {}),
            // The email studio's shape: finished sections, and which of them a new email starts with.
            ...(i.for === 'email'
              ? {
                  email: d.email,
                  tokens: at.set.cssVars,
                  sections: d.parts.filter(inChannel).map((p) => ({ id: p.id, name: p.name, use: p.use, html: emailSection(d, p) })),
                  emails: d.layouts.filter(inChannel).map((l) => ({ id: l.id, name: l.name, use: l.use, sections: emailStart(d, l) })),
                }
              : {}),
            rules: {
              always: d.rules.filter((r) => r.kind === 'do' && inChannel(r)).map((r) => ({ id: r.id, text: r.text, about: r.about })),
              never: d.rules.filter((r) => r.kind === 'dont' && inChannel(r)).map((r) => ({ id: r.id, text: r.text, about: r.about })),
            },
            voice: guide ? guidelineMarkdown(guide, locale) : null,
            pictures: files.filter((f) => f.kind !== 'font').map((f) => ({ use: `asset:${f.name}`, kind: f.kind })),
            examples: d.examples,
            // Films are cut from the same parts; their sounds are the brand's too.
            ...(i.for === 'post' ? { sounds: await sounds(), films: HOW_FILMS } : {}),
          }
        }),
    },
    {
      name: 'brand.design_render',
      module: 'brand',
      summary: `Draw a post from the design system and check it, saving nothing: slides (each { layout, slots } or { html }; several make a carousel) in one format — ${FORMATS}. Returns \`image\` (the picture; a carousel side by side) and \`check\`: ok, problems in plain sentences naming the rule (a colour or font that isn't ours, text too small or cut off, a missing logo, a rule about the words that is broken), and look_yourself: the rules only looking can check, so look at the picture. Call it until nothing is wrong, then brand.social_post_design.`,
      auditClass: 'read',
      inputSchema: renderInput,
      permission: open,
      handler: (ctx, input) =>
        refusing(async () => {
          const i = renderInput.parse(input)
          const drawn = await (await service()).drawAll({ locale: await toolLocale(ctx), userId: ctx.principal.id, slides: i.slides, format: i.format, ...(i.setId ? { setId: i.setId } : {}) })
          return { format: i.format, size: `${socialFormat(i.format).width}×${socialFormat(i.format).height}`, check: drawn.check, image: await toLookAt(await sideBySide(drawn.pictures)) }
        }),
    },
    {
      name: 'brand.social_post_design',
      module: 'brand',
      summary: `Make a social media post from the design system (Brand › Social), or redraw one with postId: slides as in brand.design_render (up to 10 make a carousel), format, title and networks (${SOCIAL_NETWORKS.join(', ')}; both needed for a new post), optional captions per network and plannedFor (YYYY-MM-DD). motion: true makes one moving picture as an MP4 (one slide whose parts move; takes up to a minute). The post is drawn, checked and saved as a draft; status ready is refused while \`check\` names a problem. Returns the post, its link, the check and the picture. Nothing is posted to the networks.`,
      auditClass: 'mutate',
      approvalRisk: 'internal',
      activity: (_input: unknown, output?: { title?: string }) => (output?.title ? `Designed the social post “${output.title}”` : 'Designed a social post'),
      inputSchema: postInput,
      permission: open,
      handler: (ctx, input) =>
        refusing(async () => {
          const i = postInput.parse(input)
          const { postId, format, slides: pictures, motion, ...rest } = i
          const before = postId ? await (await posts()).get(postId) : null
          if (postId && !before) throw new SocialPostError('not_found', said('brand_social_no_post', { id: postId }))
          // The words around the picture are checked before anything is drawn.
          const fields = before ? null : uploadPostFieldsSchema.parse({ title: '', networks: [], ...rest })
          const patch = before && Object.keys(rest).length > 0 ? updatePostInputSchema.parse({ postId, ...rest }) : null
          const drawn = await (await service()).drawAll({ locale: await toolLocale(ctx), userId: ctx.principal.id, slides: pictures, format, motion })
          const status = rest.status ?? before?.status ?? 'draft'
          if (status !== 'draft' && !drawn.check.ok && !isDirectHuman(ctx.principal)) {
            throw refuse('invalid_input', said('brand_ds_not_ready', { problems: drawn.check.problems.map((p) => p.text).join(' ') }))
          }
          const title = fields?.title ?? before!.title
          const files: UploadFile[] = drawn.video
            ? [{ name: fileName(title, format, 'mp4'), mime: 'video/mp4', bytes: drawn.video }]
            : drawn.pictures.map((p, n) => ({ name: fileName(title, format, 'png', drawn.pictures.length > 1 ? n + 1 : undefined), mime: 'image/png', bytes: p.bytes }))
          const design = socialDesignSchema.parse({ format, slides: pictures, motion, problems: drawn.check.problems, wordsChecked: drawn.check.words_checked })
          let post: SocialPost = await (await media()).designPost(postId ? { postId } : { actor: actorOf(ctx), fields: fields! }, design, files)
          if (patch) post = await (await posts()).update(patch)
          return { ...post, href: `/brand/social?post=${post.id}`, check: drawn.check, image: await toLookAt(await sideBySide(drawn.pictures)) }
        }),
    },
    {
      name: 'brand.design_draft',
      module: 'brand',
      summary:
        "Start a draft of the company's design system to change it with brand.design_save: a copy of the one in use, or with cssVars (the style's tokens: --background, --foreground, --primary, --primary-foreground, --muted, --accent, --card, --border, --radius, --font-display, --font-sans, --font-mono …) one in those colours and fonts. A company without a style starts from plain black on white. The one in use stays in use until an owner or admin uses the draft.",
      auditClass: 'mutate',
      activity: (input: { name?: string }) => `Started a draft of the design system “${input.name ?? ''}”`,
      inputSchema: draftInput,
      permission: admin,
      handler: (ctx, input) =>
        refusing(async () => {
          const i = draftInput.parse(input)
          const locale = await toolLocale(ctx)
          const sets = store()
          const design = await service()
          const active = await sets.findActiveVisualSet()
          const cssVars = { ...(active?.cssVars ?? PLAIN_TOKENS), ...i.cssVars }
          const from: BrandVisualSet = active ?? { id: '', status: 'draft', name: i.name, sourceItemId: null, pickedItemIds: [], pickerNodeId: null, seeds: null, cssVars, darkCssVars: null, pins: {}, design: null, createdAt: '', updatedAt: '' }
          const { design: own } = await design.designOf(from, locale)
          const draft = await sets.createVisualSet({
            name: i.name,
            ...(active?.sourceItemId ? { sourceItemId: active.sourceItemId } : {}),
            pickedItemIds: active?.pickedItemIds ?? [],
            ...(active?.pickerNodeId ? { pickerNodeId: active.pickerNodeId } : {}),
            cssVars,
            ...(active?.darkCssVars ? { darkCssVars: active.darkCssVars } : {}),
            seeds: active?.seeds ?? null,
            design: own,
          })
          const pins = { ...active?.pins, ...i.cssVars }
          const saved = Object.keys(pins).length > 0 ? await sets.updateVisualSet({ setId: draft.id, pins }) : draft
          return { setId: saved.id, name: saved.name, status: saved.status, href: `/brand/editor/${saved.id}`, design: saved.design }
        }),
    },
    {
      name: 'brand.design_save',
      module: 'brand',
      summary:
        'Change a DRAFT design system (brand.design_draft): colors, type, parts, layouts and rules are put in by id (an id that is there is replaced whole, a new one added); css, minCanvasText, motionSeconds, email { background, cardRadius } and examples replace what is there; remove takes ids out. Parts and layouts are HTML with {{slot}} and {{> part slot=other-slot}} / {{> part slot="words"}}; canvas parts are drawn with `css` in units of calc(N * var(--u)) (a pixel on 1080), colours as var(--ds-<id>), text sizes as class t-<id>, pictures as asset:<name>; without movement every part shows its final state. Email parts are the email studio\'s section HTML (one table with data-owl-slot). Everything is put together once before it is saved, so a broken part is refused with the reason. Nothing changes for the company until an owner or admin uses the draft.',
      auditClass: 'mutate',
      activity: (_input: unknown, output?: { name?: string }) => (output?.name ? `Changed the draft design system “${output.name}”` : 'Changed a draft design system'),
      inputSchema: saveInput,
      permission: admin,
      handler: (ctx, input) =>
        refusing(async () => {
          const i = saveInput.parse(input)
          const { at } = await drafted(i.setId, await toolLocale(ctx))
          const d = at.design
          const gone = i.remove ?? {}
          const next: Design = designSchema.parse({
            ...d,
            colors: upsert(d.colors, i.colors, gone.colors),
            type: upsert(d.type, i.type, gone.type),
            parts: upsert(d.parts, i.parts, gone.parts),
            layouts: upsert(d.layouts, i.layouts, gone.layouts),
            rules: upsert(d.rules, i.rules, gone.rules),
            ...(i.css === undefined ? {} : { css: i.css }),
            ...(i.minCanvasText === undefined ? {} : { minCanvasText: i.minCanvasText }),
            ...(i.motionSeconds === undefined ? {} : { motionSeconds: i.motionSeconds }),
            ...(i.email === undefined ? {} : { email: i.email }),
            ...(i.examples === undefined ? {} : { examples: i.examples }),
          })
          assertDrawable(next)
          const known = new Set([COMPANY_LOGO, ...(await assets().list()).filter((a) => a.kind !== 'font').map((a) => a.name)])
          const missing = assetsIn([next.css, ...next.parts.map((p) => p.html), ...next.layouts.map((l) => l.html)].join('\n')).filter((n) => !known.has(n))
          if (missing.length) throw refuse('invalid_input', said('brand_ds_asset_unknown', { names: missing.join(', ') }))
          const saved = await store().updateVisualSet({ setId: i.setId, design: next })
          return { setId: saved.id, name: saved.name, design: saved.design }
        }),
    },
    {
      name: 'brand.design_asset_list',
      module: 'brand',
      summary: 'The files of the design system: its own fonts (family, weight, style), logos and pictures (a part uses one as asset:<name>).',
      auditClass: 'read',
      inputSchema: z.object({}).strict(),
      permission: open,
      handler: async () => ({ assets: (await assets().list()).map((a) => ({ ...a, url: assetUrl(a.id) })) }),
    },
    {
      name: 'brand.design_asset_get',
      module: 'brand',
      summary: `One logo or picture of the design system by its name, to look at or to use elsewhere (an email, a document): the picture itself. ${COMPANY_LOGO} is the logo from the company settings. A font is read by its id (brand.design_asset_list): the file itself, with its weight and style.`,
      auditClass: 'read',
      inputSchema: assetNameInput,
      permission: open,
      handler: (_ctx, input) =>
        refusing(async () => {
          const { name } = assetNameInput.parse(input)
          const file = z.string().uuid().safeParse(name).success ? await assets().file(name) : null
          if (file?.kind === 'font') {
            return { name: file.name, font: { weight: file.weight, style: file.style, mime: file.mime, dataB64: Buffer.from(file.bytes).toString('base64') } }
          }
          const picture = await (await service()).picture(name)
          if (!picture) throw refuse('invalid_input', said('brand_ds_asset_gone'))
          return { name, image: { mime: picture.mime, dataB64: Buffer.from(picture.bytes).toString('base64') } }
        }),
    },
    {
      name: 'brand.design_asset_add',
      module: 'brand',
      summary:
        "Add a file to the design system: a font { kind: font, name: the family as the style names it, weight ('400' or a range '100 900'), style, dataB64: a woff2 }, or a logo or picture { kind: logo | image, name (lower-case-with-dashes; parts use it as asset:<name>), dataB64: PNG, JPEG or WebP }. The same name (a font: same family, weight and style) takes the old file's place, in every version. At most 3 MB.",
      auditClass: 'mutate',
      activity: (_input: unknown, output?: { name?: string }) => (output?.name ? `Added “${output.name}” to the design system` : 'Added a file to the design system'),
      inputSchema: assetAddSchema,
      permission: admin,
      handler: (ctx, input) =>
        refusing(async () => {
          const added = await assets().put(readAsset(assetAddSchema.parse(input)), ctx.principal.id)
          return { ...added, url: assetUrl(added.id) }
        }),
    },
    {
      name: 'brand.design_asset_remove',
      module: 'brand',
      summary: 'Take a font, logo or picture out of the design system. Refused while the style in use needs it.',
      auditClass: 'mutate',
      activity: (_input: unknown, output?: { removed?: string }) => (output?.removed ? `Took “${output.removed}” out of the design system` : 'Took a file out of the design system'),
      inputSchema: assetIdInput,
      permission: admin,
      handler: (_ctx, input) =>
        refusing(async () => {
          const { assetId } = assetIdInput.parse(input)
          const list = await assets().list()
          const asset = list.find((a) => a.id === assetId)
          if (!asset) throw refuse('invalid_input', said('brand_ds_asset_gone'))
          const active = await store().findActiveVisualSet()
          const inUse =
            asset.kind === 'font'
              ? Object.entries(active?.cssVars ?? {}).some(([token, value]) => token.startsWith('--font-') && value.includes(asset.name))
              : active?.design
                ? assetsIn(JSON.stringify(active.design)).includes(asset.name)
                : false
          if (inUse) throw refuse('invalid_input', said('brand_ds_asset_in_use', { name: asset.name }))
          await assets().remove(assetId)
          return { removed: asset.name }
        }),
    },
  ]
}

function actorOf(ctx: ToolContext): SocialActor {
  return actsAsMember(ctx.principal) ? { kind: 'user', userId: ctx.principal.id } : { kind: 'agent', id: ctx.principal.id }
}

/** `<title>-<format>.png`, a carousel's pictures numbered. */
function fileName(title: string, format: string, extension: string, n?: number): string {
  const stem = materialFileName(title, { id: format } as Parameters<typeof materialFileName>[1], '').replace(/\.$/, '')
  return `${stem}${n === undefined ? '' : `-${n}`}.${extension}`
}
