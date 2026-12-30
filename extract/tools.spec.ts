import { describe, expect, it, vi } from 'vitest'
import { InMemoryBrandStore } from '../store'
import { bindTestHost, TestActivations, TestLlmNotConfiguredError, TestToolRegistry } from 'eigen-sdk/official/test-kernel'
import type { ToolContext } from 'eigen-sdk/official'
import { expandSeeds } from '../style-format/expand'
import { validSeeds } from '../style-format/seeds.spec'
import { BrowserUnavailableError } from './capture-errors'
import { GuideUploadError } from './guide'
import { InMemoryBrandExtractionStore, type BrandExtractionStore } from './store'
import type { CANDIDATE_LABELS, ProposedCandidate } from './propose'
import type { GuideDecide } from '../guide/review'
import type { SiteReadDeps } from './site/read'
import { createBrandExtractTools, type BrandExtractToolDeps, type ProposeGuideStep } from './tools'
import { measuredSite } from './site/fixture'

// toolError / humanDecisionRequired throw the SDK host's refusal: the test host's (code on the error).
bindTestHost()

const humanAdmin: ToolContext = {
  principal: { id: 'owner-1', kind: 'human', roles: ['admin'] },
  requestId: 'req-1',
}

const agentPrincipal: ToolContext = {
  principal: { id: 'orchestrator', kind: 'agent', roles: ['admin', 'agent'] },
  requestId: 'req-2',
}

function fakeCapture() {
  return vi.fn(async (url: string) => ({
    facts: {
      selectors: {},
      themeColor: null,
      title: 'Captured Site',
      colorCensus: [{ color: '#22e876', count: 5 }],
    },
    measure: measuredSite(),
    screenshotB64: 'c2hvdA==',
    title: 'Captured Site',
    ...(url ? {} : {}),
  }))
}

function proposedCandidates(): ProposedCandidate[] {
  const expanded = expandSeeds(validSeeds())
  const candidate = (label: (typeof CANDIDATE_LABELS)[number]) => ({
    label,
    seeds: validSeeds(),
    cssVars: expanded.cssVars,
    darkCssVars: expanded.darkCssVars,
  })
  return [candidate('Color-led'), { label: 'Type-led', error: 'invalid json' }, candidate('Structure-led')]
}

/** The decision model's part: every piece of the fixture gets its job. */
const JOBS: Record<string, string> = { '#000000': 'main', '#efefef': 'box', '#ffc800': 'accent', 'button-0': 'main', 'box-0': 'tile' }
function fakeSite(decide?: GuideDecide): SiteReadDeps {
  const answer = (async (kind: { choices: readonly string[] }, questions: { log: Record<string, string> }[]) =>
    questions.map((q) => {
      const choice = JOBS[q.log.what!] ?? kind.choices.at(-1)!
      return { choice, confidence: 1, distribution: { [choice]: 1 } }
    })) as unknown as GuideDecide
  return { decide: decide ?? answer, companyName: async () => 'Hofladen Winter', hasLogo: async () => false }
}

function fakeProposeGuide() {
  return vi.fn<ProposeGuideStep>(async () => proposedCandidates())
}

function wiredRegistry(deps: BrandExtractToolDeps = {}) {
  const store = deps.store ?? new InMemoryBrandExtractionStore()
  const brand = deps.brand ?? new InMemoryBrandStore()
  const activations = new TestActivations()
  const registry = new TestToolRegistry({ activations })
  for (const descriptor of createBrandExtractTools({ store, brand, ...deps }))
    registry.register(descriptor)
  return { store, brand, registry, activations }
}

describe('brand extraction tools', () => {
  it('descriptor surface: external/mutate audit classes and admin-only roles', () => {
    const tools = createBrandExtractTools({
      store: new InMemoryBrandExtractionStore(),
      capture: fakeCapture(),
    })
    expect(tools.map((t) => t.name)).toEqual([
      'brand.extract_start',
      'brand.extract_read',
      'brand.extract_guide_start',
      'brand.extract_propose',
      'brand.extract_judge',
      'brand.extract_accept',
      'brand.extract_session_get',
    ])
    const byName = new Map(tools.map((t) => [t.name, t]))
    expect(byName.get('brand.extract_start')!.auditClass).toBe('external')
    expect(byName.get('brand.extract_read')!.auditClass).toBe('external')
    expect(byName.get('brand.extract_guide_start')!.auditClass).toBe('mutate')
    expect(byName.get('brand.extract_propose')!.auditClass).toBe('external')
    expect(byName.get('brand.extract_judge')!.auditClass).toBe('mutate')
    expect(byName.get('brand.extract_accept')!.auditClass).toBe('mutate')
    expect(byName.get('brand.extract_session_get')!.auditClass).toBe('read')
    for (const descriptor of tools) {
      if (descriptor.auditClass === 'read') {
        expect(descriptor.permission.roles).toEqual(['admin', 'agent'])
      } else {
        expect(descriptor.permission.roles).toEqual(['admin'])
      }
    }
  })

  it('extract_start captures the site and stores round 0 facts', async () => {
    const capture = fakeCapture()
    const { registry, activations } = wiredRegistry({ capture })
    await activations.set('brand', true)
    const result = (await registry.execute(
      'brand.extract_start',
      { url: 'https://example.com' },
      humanAdmin,
    )) as { sessionId: string; title: string; digestSummary: string }
    expect(result.title).toBe('Captured Site')
    expect(result.digestSummary).toContain('SITE: Captured Site')
    expect(capture).toHaveBeenCalledWith('https://example.com')
  })

  it('extract_start reads a bare host as https and refuses a non-URL as a validation error', async () => {
    const capture = fakeCapture()
    const { registry, activations } = wiredRegistry({ capture })
    await activations.set('brand', true)
    await registry.execute('brand.extract_start', { url: 'www.eigenenterprise.app' }, humanAdmin)
    expect(capture).toHaveBeenCalledWith('https://www.eigenenterprise.app')
    await expect(
      registry.execute('brand.extract_start', { url: 'not a url' }, humanAdmin),
    ).rejects.toThrow(/not a web address/)
  })

  it('extract_start passes the typed no-browser failure through and opens no session', async () => {
    const store = new InMemoryBrandExtractionStore()
    const capture = vi.fn(async () => {
      throw new BrowserUnavailableError('/opt/pw/chrome-headless-shell')
    })
    const createSession = vi.spyOn(store, 'createSession')
    const { registry, activations } = wiredRegistry({ store, capture })
    await activations.set('brand', true)
    await expect(
      registry.execute('brand.extract_start', { url: 'https://example.com' }, humanAdmin),
    ).rejects.toBeInstanceOf(BrowserUnavailableError)
    expect(createSession).not.toHaveBeenCalled()
  })

  it('extract_start is human-only (G8): agents get permission_denied', async () => {
    const { registry, activations } = wiredRegistry({ capture: fakeCapture() })
    await activations.set('brand', true)
    await expect(
      registry.execute('brand.extract_start', { url: 'https://example.com' }, agentPrincipal),
    ).rejects.toMatchObject({ code: 'permission_denied' })
  })

  it('judge/accept mutations are human-only too', async () => {
    const { store, registry, activations } = wiredRegistry({ capture: fakeCapture() })
    await activations.set('brand', true)
    const session = await store.createSession({ url: 'https://example.com', title: 'x', measured: measuredSite() })
    for (const [tool, input] of [
      ['brand.extract_judge', { sessionId: session.id, round: 0, chosen: null }],
      ['brand.extract_accept', { sessionId: session.id, name: 'x' }],
    ] as const) {
      await expect(registry.execute(tool, input, agentPrincipal)).rejects.toMatchObject({
        code: 'permission_denied',
      })
    }
  })

  it('a website is read into one style and becomes a draft without what was left out', async () => {
    const { store, registry, activations, brand } = wiredRegistry({ capture: fakeCapture(), site: fakeSite() })
    await activations.set('brand', true)
    const { sessionId } = (await registry.execute('brand.extract_start', { url: 'https://example.com' }, humanAdmin)) as { sessionId: string }

    const read = (await registry.execute('brand.extract_read', { sessionId }, humanAdmin)) as { found: { cssVars: Record<string, string> } }
    expect(read.found.cssVars).toMatchObject({ '--primary': '#000000', '--accent': '#ffc800' })
    expect(await store.getFound(sessionId)).toEqual(read.found)

    const { setId } = (await registry.execute('brand.extract_accept', { sessionId, name: 'Hofladen', without: ['marker'] }, humanAdmin)) as { setId: string }
    const draft = (await brand.getVisualSet(setId))!
    expect(draft).toMatchObject({ name: 'Hofladen', status: 'draft', cssVars: read.found.cssVars })
    expect(draft.design!.parts.map((p) => p.id)).toEqual(['logo', 'pill', 'tile', 'tile-accent'])
    expect(await brand.findActiveVisualSet()).toBeNull()
    expect((await store.requireSession(sessionId)).status).toBe('accepted')
    await expect(registry.execute('brand.extract_accept', { sessionId, name: 'Again' }, humanAdmin)).rejects.toMatchObject({ code: 'closed' })
  })

  it('says plainly when no AI is connected, and keeps the measured site', async () => {
    const decide = vi.fn(async () => {
      throw new TestLlmNotConfiguredError('no slot')
    }) as unknown as GuideDecide
    const { store, registry, activations } = wiredRegistry({ site: fakeSite(decide) })
    await activations.set('brand', true)
    const session = await sessionFixture(store)
    await expect(registry.execute('brand.extract_read', { sessionId: session.id }, humanAdmin)).rejects.toMatchObject({ code: 'no_ai' })
    expect(await store.getMeasured(session.id)).not.toBeNull()
  })

  it('a website can’t be taken before it was read, and is not suggested in rounds', async () => {
    const { store, registry, activations } = wiredRegistry()
    await activations.set('brand', true)
    const session = await sessionFixture(store)
    await expect(registry.execute('brand.extract_accept', { sessionId: session.id, name: 'x' }, humanAdmin)).rejects.toMatchObject({ code: 'not_read' })
    await expect(registry.execute('brand.extract_propose', { sessionId: session.id }, humanAdmin)).rejects.toMatchObject({ code: 'not_read' })
  })

  it('extract_session_get returns rounds (agents may read) and fails loud on unknown ids', async () => {
    const { store, registry, activations } = wiredRegistry({ capture: fakeCapture() })
    await activations.set('brand', true)
    const session = await sessionFixture(store)
    const result = (await registry.execute(
      'brand.extract_session_get',
      { sessionId: session.id },
      agentPrincipal,
    )) as { session: { id: string }; rounds: number[] }
    expect(result.session.id).toBe(session.id)
    expect(result.rounds).toHaveLength(1)
    await expect(
      registry.execute(
        'brand.extract_session_get',
        { sessionId: '0b8f8d9e-6a1e-4b3e-9c2f-1a2b3c4d5e6f' },
        agentPrincipal,
      ),
    ).rejects.toThrow(/unknown brand extraction session/)
  })
})

describe('brand guide upload tools', () => {
  // "%PDF-1.7\n" and a PNG signature: the format, not the name, decides the type.
  const PDF_B64 = 'JVBERi0xLjcK'
  const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUg=='

  it('extract_guide_start stores the guide with a new session and records round 0 without a screenshot', async () => {
    const { store, registry, activations } = wiredRegistry()
    await activations.set('brand', true)
    const started = (await registry.execute(
      'brand.extract_guide_start',
      { filename: 'Kindred CI.pdf', dataB64: PDF_B64 },
      humanAdmin,
    )) as { sessionId: string; title: string; guide: unknown }
    expect(started.title).toBe('Kindred CI.pdf')
    expect(started.guide).toEqual({
      filename: 'Kindred CI.pdf',
      mime: 'application/pdf',
      sizeBytes: 9,
    })
    await expect(store.requireSession(started.sessionId)).resolves.toMatchObject({
      source: 'guide',
      url: null,
    })
    await expect(store.getGuide(started.sessionId)).resolves.toEqual({
      filename: 'Kindred CI.pdf',
      mime: 'application/pdf',
      sizeBytes: 9,
      base64: PDF_B64,
    })
    const round0 = await store.getRound(started.sessionId, 0)
    expect(round0).toMatchObject({ screenshotB64: '', candidates: [] })
    expect(round0!.digest).toContain('BRAND GUIDE: “Kindred CI.pdf”')
  })

  it('extract_guide_start refuses an unsupported file with a typed error and opens no session', async () => {
    const store = new InMemoryBrandExtractionStore()
    const createGuideSession = vi.spyOn(store, 'createGuideSession')
    const { registry, activations } = wiredRegistry({ store })
    await activations.set('brand', true)
    const gif = Buffer.from('GIF89a......').toString('base64')
    const err = await registry
      .execute('brand.extract_guide_start', { filename: 'anim.gif', dataB64: gif }, humanAdmin)
      .catch((e: unknown) => e)
    expect(err).toBeInstanceOf(GuideUploadError)
    expect((err as GuideUploadError).code).toBe('unsupported_type')
    expect(createGuideSession).not.toHaveBeenCalled()
  })

  it('extract_guide_start refuses malformed base64 at the input schema', async () => {
    const { registry, activations } = wiredRegistry()
    await activations.set('brand', true)
    await expect(
      registry.execute(
        'brand.extract_guide_start',
        { filename: 'g.pdf', dataB64: 'not base64!' },
        humanAdmin,
      ),
    ).rejects.toMatchObject({ code: 'invalid_input' })
  })

  it('extract_guide_start is human-only (G8)', async () => {
    const { registry, activations } = wiredRegistry()
    await activations.set('brand', true)
    await expect(
      registry.execute(
        'brand.extract_guide_start',
        { filename: 'g.pdf', dataB64: PDF_B64 },
        agentPrincipal,
      ),
    ).rejects.toMatchObject({ code: 'permission_denied' })
  })

  it('propose on a guide session reads the guide (not a digest) and feeds back prior verdicts', async () => {
    const proposeGuide = fakeProposeGuide()
    const { store, registry, activations } = wiredRegistry({ proposeGuide })
    await activations.set('brand', true)
    const started = (await registry.execute(
      'brand.extract_guide_start',
      { filename: 'board.png', dataB64: PNG_B64 },
      humanAdmin,
    )) as { sessionId: string }

    const first = (await registry.execute(
      'brand.extract_propose',
      { sessionId: started.sessionId },
      humanAdmin,
    )) as {
      round: number
    }
    expect(first.round).toBe(1)
    expect(proposeGuide).toHaveBeenCalledWith({
      userId: 'owner-1',
      guide: { filename: 'board.png', mime: 'image/png', sizeBytes: 16, base64: PNG_B64 },
      priorRounds: [],
      aiSessionId: started.sessionId,
    })
    expect((await store.getRound(started.sessionId, 1))!.screenshotB64).toBe('')

    await registry.execute(
      'brand.extract_judge',
      { sessionId: started.sessionId, round: 1, chosen: null, note: 'warmer neutrals' },
      humanAdmin,
    )
    await registry.execute('brand.extract_propose', { sessionId: started.sessionId }, humanAdmin)
    const second = proposeGuide.mock.calls[1][0] as unknown as {
      priorRounds: Array<{ verdict: unknown }>
    }
    expect(second.priorRounds[0].verdict).toEqual({ chosen: null, note: 'warmer neutrals' })
  })

  it('the full loop runs for a guide: start -> propose -> judge -> accept stages a corpus item naming the guide', async () => {
    const { store, registry, activations } = wiredRegistry({ proposeGuide: fakeProposeGuide() })
    await activations.set('brand', true)
    const started = (await registry.execute(
      'brand.extract_guide_start',
      { filename: 'Kindred CI.pdf', dataB64: PDF_B64 },
      humanAdmin,
    )) as { sessionId: string }
    await registry.execute('brand.extract_propose', { sessionId: started.sessionId }, humanAdmin)
    await registry.execute(
      'brand.extract_judge',
      { sessionId: started.sessionId, round: 1, chosen: 0 },
      humanAdmin,
    )
    const accepted = (await registry.execute(
      'brand.extract_accept',
      { sessionId: started.sessionId, name: 'Kindred print' },
      humanAdmin,
    )) as { corpusItem: { provenance: Record<string, unknown> } }
    expect(accepted.corpusItem.provenance).toMatchObject({
      source: 'extraction',
      note: 'brand guide “Kindred CI.pdf”',
    })
    await expect(store.requireSession(started.sessionId)).resolves.toMatchObject({
      status: 'accepted',
    })
  })

  it('extract_session_get names the guide (no bytes) for a guide session, null for a URL session', async () => {
    const { store, registry, activations } = wiredRegistry()
    await activations.set('brand', true)
    const started = (await registry.execute(
      'brand.extract_guide_start',
      { filename: 'Kindred CI.pdf', dataB64: PDF_B64 },
      humanAdmin,
    )) as { sessionId: string }
    const guideRead = (await registry.execute(
      'brand.extract_session_get',
      { sessionId: started.sessionId },
      agentPrincipal,
    )) as { guide: unknown }
    expect(guideRead.guide).toEqual({
      filename: 'Kindred CI.pdf',
      mime: 'application/pdf',
      sizeBytes: 9,
    })
    const site = await sessionFixture(store)
    const siteRead = (await registry.execute(
      'brand.extract_session_get',
      { sessionId: site.id },
      agentPrincipal,
    )) as {
      guide: unknown
    }
    expect(siteRead.guide).toBeNull()
  })
})

async function sessionFixture(store: BrandExtractionStore) {
  const session = await store.createSession({ url: 'https://example.com', title: 'Example', measured: measuredSite() })
  await store.createRound({
    sessionId: session.id,
    round: 0,
    digest: 'SITE: Example',
    screenshotB64: 'c2hvdA==',
    candidates: [],
  })
  return session
}
