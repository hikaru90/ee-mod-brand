import type { CaptureResult } from './capture'
import { z } from 'zod'
import { isDirectHuman, toolError, toolLocale, type ToolDescriptor, type ToolContext } from 'eigen-sdk/official'
import { digestFacts } from './facts-digest'
import { checkGuideUpload, guideDigest } from './guide'
import {
  proposeCandidatesFromGuide,
  type GuideForModel,
  type ProposedCandidate,
  type PriorRound,
} from './propose'
import { siteUrlSchema } from './site-url'
import { designIdSchema } from '../design/types'
import { readAsset, type DesignAssetStore } from '../design/assets'
import { leaveOut } from './site/build'
import { readSite, SiteReadError, type SiteReadDeps } from './site/read'
import {
  defaultBrandExtractionStore,
  judgeRoundInputSchema,
  type BrandExtractionStore,
  type BrandGuide,
  type JudgeRoundInput,
} from './store'
import { defaultBrandStore, type BrandStore } from '../store'
import { said, saying } from '../said'

/**
 * Kernel tools for getting a brand style from what the company already has.
 *
 * A website is read (extract_start → extract_read): the browser measures what the page paints, the decision
 * model says what each piece is for, and one design system comes out, made of the site's own colours, fonts
 * and parts (extract/site/). A brand guide goes through the judge loop (phase-2d M2): three suggestions per
 * round, the owner picks the closest. Accepting makes a draft style; the one in use stays.
 *
 * G8: extraction is owner-owned — mutation/external tools require a human
 * admin principal AND the ['admin'] role; reads are admin+agent.
 */

export type ProposeGuideStep = (args: {
  userId: string
  guide: BrandGuide
  priorRounds: PriorRound[]
  aiSessionId?: string
}) => Promise<ProposedCandidate[]>

export type BrandExtractToolDeps = {
  store?: BrandExtractionStore
  /** Where the accepted look becomes a draft brand style. */
  brand?: BrandStore
  capture?: (url: string) => Promise<CaptureResult>
  /** The propose step for guide sessions (default = gateway proposer with the guide attached). */
  proposeGuide?: ProposeGuideStep
  /** Reading a measured website (default = the decision model, the company's name and logo). */
  site?: SiteReadDeps
  /** Where the picture of a logo goes. */
  assets?: DesignAssetStore
}

function requireHuman(ctx: ToolContext): void {
  // The person's own click: the brain acting for them (CB3) does not count (G8).
  if (!isDirectHuman(ctx.principal)) {
    throw saying(
      (text) => toolError('permission_denied', text),
      said('brand_human_only_extract', { principal: ctx.principal.id, kind: ctx.principal.kind }),
    )
  }
}

const startInput = z.object({ url: siteUrlSchema })
const guideStartInput = z.object({
  filename: z.string().min(1),
  /** The guide's bytes, standard base64 (the upload route encodes the multipart file). */
  dataB64: z
    .string()
    .min(1)
    .regex(/^[A-Za-z0-9+/]*={0,2}$/, 'must be base64')
    .refine((value) => value.length % 4 === 0, 'must be base64 (length a multiple of 4)'),
})
const proposeInput = z.object({ sessionId: z.string().uuid() })
const readInput = z.object({ sessionId: z.string().uuid() })
const acceptInput = z.object({
  sessionId: z.string().uuid(),
  name: z.string().min(1),
  /** A website's style: ids of colours and parts to leave out. */
  without: z.array(designIdSchema).max(60).optional(),
})
const sessionGetInput = z.object({ sessionId: z.string().uuid() })

async function defaultCapture(url: string): Promise<CaptureResult> {
  const { captureSite } = await import('./capture')
  return captureSite(url)
}

async function defaultSiteDeps(): Promise<SiteReadDeps> {
  const { liveDesignDeps } = await import('../server/design')
  const live = liveDesignDeps()
  return { decide: live.decide, companyName: live.companyName, hasLogo: async () => (await live.logo()) !== null }
}

async function defaultAssets(): Promise<DesignAssetStore> {
  const { defaultDesignAssetStore } = await import('../design/assets')
  return defaultDesignAssetStore()
}

async function defaultProposeGuideStep(
  args: Parameters<ProposeGuideStep>[0],
): Promise<ProposedCandidate[]> {
  const guide: GuideForModel = {
    filename: args.guide.filename,
    mime: args.guide.mime,
    base64: args.guide.base64,
  }
  return proposeCandidatesFromGuide(
    {},
    {
      userId: args.userId,
      guide,
      priorRounds: args.priorRounds,
      ...(args.aiSessionId === undefined ? {} : { aiSessionId: args.aiSessionId }),
    },
  )
}

export function createBrandExtractTools(deps: BrandExtractToolDeps = {}): ToolDescriptor[] {
  const brand = deps.brand ?? defaultBrandStore()
  const store = deps.store ?? defaultBrandExtractionStore()
  const capture = deps.capture ?? defaultCapture
  const proposeGuide = deps.proposeGuide ?? defaultProposeGuideStep
  const mutationPermission = { roles: ['admin'] }
  const readPermission = { roles: ['admin', 'agent'] }

  return [
    {
      name: 'brand.extract_start',
      module: 'brand',
      summary:
        'Open a public website in the headless browser (SSRF-guarded), measure what it paints (colours, text styles, boxes, buttons, logo) and open an extraction session with a screenshot. Next: brand.extract_read.',
      auditClass: 'external',
      activity: (input: z.infer<typeof startInput>) => `Started reading the brand of ${input.url}`,
      inputSchema: startInput,
      permission: mutationPermission,
      handler: async (ctx, input) => {
        requireHuman(ctx)
        const { url } = startInput.parse(input)
        const result = await capture(url)
        const session = await store.createSession({
          url,
          title: result.title ? result.title : null,
          measured: result.measure,
        })
        const digest = digestFacts(result.facts)
        await store.createRound({
          sessionId: session.id,
          round: 0,
          digest,
          screenshotB64: result.screenshotB64,
          candidates: [],
        })
        return { sessionId: session.id, title: session.title, digestSummary: digest }
      },
    },
    {
      name: 'brand.extract_read',
      module: 'brand',
      summary:
        "Read the style of a measured website: the decision model says what each colour, button and box is for, and one design system comes out, made of the site's own logo, colours, fonts, parts and example posts. Kept with the session; brand.extract_accept makes it a draft style.",
      auditClass: 'external',
      activity: () => 'Read the brand style of a website',
      inputSchema: readInput,
      permission: mutationPermission,
      handler: async (ctx, input) => {
        requireHuman(ctx)
        const { sessionId } = readInput.parse(input)
        const session = await store.requireSession(sessionId)
        if (session.source !== 'url') throw new SiteReadError('not_a_site', said('brand_site_not_a_site'))
        if (session.status !== 'active') throw new SiteReadError('closed', said('brand_site_closed'))
        const measure = await store.getMeasured(sessionId)
        if (!measure) throw new SiteReadError('not_measured', said('brand_site_not_measured'))
        const found = await readSite(deps.site ?? (await defaultSiteDeps()), {
          measure,
          logoName: `site-logo-${sessionId.slice(0, 8)}`,
          userId: ctx.principal.id,
          locale: await toolLocale(ctx),
        })
        await store.saveFound(sessionId, found)
        return { sessionId, found }
      },
    },
    {
      name: 'brand.extract_guide_start',
      module: 'brand',
      summary:
        'Open an extraction session from an uploaded brand guide (PDF, PNG, JPEG or WebP; base64). The guide is stored with the session; proposals read it through the LLM gateway, then the same judge -> accept loop as a site capture.',
      auditClass: 'mutate',
      activity: (input: z.infer<typeof guideStartInput>) =>
        `Uploaded the brand guide “${input.filename}”`,
      inputSchema: guideStartInput,
      permission: mutationPermission,
      handler: async (ctx, input) => {
        requireHuman(ctx)
        const { filename, dataB64 } = guideStartInput.parse(input)
        const meta = checkGuideUpload({
          filename,
          bytes: new Uint8Array(Buffer.from(dataB64, 'base64')),
        })
        const session = await store.createGuideSession({ guide: { ...meta, base64: dataB64 } })
        await store.createRound({
          sessionId: session.id,
          round: 0,
          digest: guideDigest(meta),
          screenshotB64: '',
          candidates: [],
        })
        return { sessionId: session.id, title: session.title, guide: meta }
      },
    },
    {
      name: 'brand.extract_propose',
      module: 'brand',
      summary:
        'Propose three seed candidates (color/type/structure lenses) for an uploaded brand guide via the LLM gateway; prior judge verdicts feed the next round. A website is read with brand.extract_read instead.',
      auditClass: 'external',
      activity: () => 'Proposed a round of brand looks',
      inputSchema: proposeInput,
      permission: mutationPermission,
      handler: async (ctx, input) => {
        requireHuman(ctx)
        const { sessionId } = proposeInput.parse(input)
        const session = await store.requireSession(sessionId)
        if (session.source !== 'guide') throw new SiteReadError('not_read', said('brand_site_use_read'))
        if (session.status !== 'active') {
          throw new Error(
            `session ${sessionId} is ${session.status}; only active sessions accept proposals`,
          )
        }
        const rounds = await store.listRounds(sessionId)
        const factsRound = rounds.find((r) => r.round === 0)
        if (!factsRound) {
          throw new Error(`session ${sessionId} has no capture round 0 — start a session first`)
        }
        const priorRounds = rounds
          .filter((r) => r.round >= 1 && r.verdict !== null)
          .map((r) => ({
            round: r.round,
            verdict: r.verdict!,
            candidateLabels: r.candidates.map((c) => c.label),
          }))
        const guide = await store.getGuide(sessionId)
        if (!guide) throw new Error(`guide session ${sessionId} has no stored brand guide`)
        const candidates = await proposeGuide({
          userId: ctx.principal.id,
          guide,
          priorRounds,
          aiSessionId: sessionId,
        })
        const nextRound = (rounds[rounds.length - 1]?.round ?? -1) + 1
        const round = await store.createRound({
          sessionId,
          round: nextRound,
          digest: factsRound.digest,
          screenshotB64: factsRound.screenshotB64,
          candidates,
        })
        return { sessionId, round: round.round, candidates }
      },
    },
    {
      name: 'brand.extract_judge',
      module: 'brand',
      summary:
        'Record the owner verdict for a candidate round (chosen = candidate index, or null to reject the round, with optional corrective note).',
      auditClass: 'mutate',
      activity: (input: JudgeRoundInput) =>
        input.chosen === null
          ? 'Turned down a round of brand looks'
          : 'Picked one of the proposed brand looks',
      inputSchema: judgeRoundInputSchema,
      permission: mutationPermission,
      handler: async (ctx, input) => {
        requireHuman(ctx)
        const parsed = judgeRoundInputSchema.parse(input)
        const round = await store.judgeRound(parsed)
        return { sessionId: round.sessionId, round: round.round, verdict: round.verdict }
      },
    },
    {
      name: 'brand.extract_accept',
      module: 'brand',
      summary:
        'Take the result as a draft brand style (setId; adapt it with brand.visual_set_update and brand.design_save) and close the session. A website: the style brand.extract_read found, without the colours and parts named in `without`. A brand guide: the chosen candidate of a judged round, also staged as a brand corpus item. The current style stays in use.',
      auditClass: 'mutate',
      activity: (input: z.infer<typeof acceptInput>) =>
        `Got the brand style “${input.name}” as a draft`,
      inputSchema: acceptInput,
      permission: mutationPermission,
      handler: async (ctx, input) => {
        requireHuman(ctx)
        const { sessionId, name, without } = acceptInput.parse(input)
        const session = await store.requireSession(sessionId)
        if (session.source === 'url') {
          if (session.status !== 'active') throw new SiteReadError('closed', said('brand_site_closed'))
          const found = await store.getFound(sessionId)
          if (!found) throw new SiteReadError('not_read', said('brand_site_not_read'))
          const style = leaveOut(found, without ?? [])
          const assets = deps.assets ?? (await defaultAssets())
          for (const [picture, dataB64] of Object.entries(style.pictures)) await assets.put(readAsset({ kind: 'logo', name: picture, dataB64 }), ctx.principal.id)
          const draft = await brand.createVisualSet({ name, pickedItemIds: [], cssVars: style.cssVars, design: style.design })
          await store.closeAccepted(sessionId)
          return { setId: draft.id }
        }
        const staged = await store.accept(sessionId, name)
        const item = staged.corpusItem
        const draft = await brand.createVisualSet({
          name,
          pickedItemIds: [item.id],
          cssVars: item.cssVars,
          ...(item.darkCssVars ? { darkCssVars: item.darkCssVars } : {}),
          seeds: item.seeds,
        })
        return { stagedId: staged.id, corpusItem: item, setId: draft.id }
      },
    },
    {
      name: 'brand.extract_session_get',
      module: 'brand',
      summary:
        'Read a full extraction session: session state, for a website the style read from it (found; null until brand.extract_read), every round (digest, screenshot, candidates, verdict), and for a guide session the guide (name, type, size; not its bytes).',
      auditClass: 'read',
      inputSchema: sessionGetInput,
      permission: readPermission,
      handler: async (_ctx, input) => {
        const { sessionId } = sessionGetInput.parse(input)
        const session = await store.requireSession(sessionId)
        const rounds = await store.listRounds(sessionId)
        const guide = session.source === 'guide' ? await store.getGuideMeta(sessionId) : null
        const found = session.source === 'url' ? await store.getFound(sessionId) : null
        return { session, rounds, guide, found }
      },
    },
  ]
}
