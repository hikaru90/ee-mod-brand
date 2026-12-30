<script lang="ts">
  import { Button, goto, Heading, invalidateAll, Input, Label, Text, Textarea } from 'eigen-sdk/official/ui'
  import type { load } from './+page.server'
  import { resolve } from 'eigen-sdk/official/ui'
  import { ErrorNotice } from 'eigen-sdk/official/ui'
  import { shownErrorOf, type ShownError } from 'eigen-sdk/official/ui'
  import type { PageProps } from 'eigen-sdk/official/ui/types'
  import { m } from '../../../ui/m'
  import { docTitle } from 'eigen-sdk/official/ui'
  import { BrandRequestError, brandRequestError, brandShownError } from '../brand-errors'
  import SiteResult from './site-result.svelte'
  import SourceOptions from './source-options.svelte'
  import SpecimenMini from './specimen-mini.svelte'

  type Candidate = { label: string; cssVars?: Record<string, string>; error?: string }
  type GuideMeta = { filename: string; mime: string; sizeBytes: number }

  /** A typed failure the server answered in plain words ({ message, code }), e.g. no browser for capture. */
  class PlainError extends BrandRequestError {
    readonly code: string
    constructor(shown: ShownError, code: string) {
      super(shown)
      this.code = code
    }
  }

  let { data }: { data: PageProps<typeof load>['data'] } = $props()

  let name = $state('')
  let note = $state('')
  let sessionId = $state(data.initial?.session.id ?? '')
  let sessionUrl = $state(data.initial?.session.url ?? '')
  let sessionTitle = $state(data.initial?.session.title ?? '')
  let screenshotB64 = $state(data.initial?.screenshotB64 ?? '')
  let guide = $state<GuideMeta | null>(data.initial?.guide ?? null)
  let captureError = $state<ShownError | null>(null)
  let uploadError = $state<ShownError | null>(null)
  let currentRound = $state<number | null>(data.initial?.latestRound?.round ?? null)
  let candidates = $state<Candidate[]>(data.initial?.latestRound?.candidates ?? [])
  let roundJudged = $state<boolean>((data.initial?.latestRound?.verdict ?? null) !== null)
  let judged = $state<{ round: number; chosen: number; candidate: Candidate | null } | null>(
    data.initial?.judged ?? null,
  )
  let busy = $state(false)
  /** What is happening while someone waits for a website. */
  let step = $state<'open' | 'read' | null>(null)
  const site = $derived(data.initial?.site ?? null)
  const isSite = $derived(data.initial?.session.source === 'url')
  const taken = $derived(data.initial?.session.status === 'accepted')
  /** A website's session is what the server says it is; only a brand guide's rounds are kept here. */
  const shown = $derived({
    title: data.initial?.session.title ?? sessionTitle,
    url: data.initial?.session.url ?? sessionUrl,
    screenshotB64: data.initial?.screenshotB64 || screenshotB64,
  })
  const host = $derived(data.initial?.session.url ? new URL(data.initial.session.url).hostname.replace(/^www\./, '') : '')
  let error = $state<ShownError | null>(null)

  const candidateCount = $derived(candidates.filter((c) => !c.error).length)
  const canAccept = $derived(sessionId !== '' && !busy && judged !== null && name.trim().length > 0)

  async function readResult(path: string, response: Response): Promise<Record<string, unknown>> {
    const text = await response.text()
    if (!response.ok) {
      const body = parsedObject(text)
      if (typeof body?.message === 'string' && typeof body.code === 'string') {
        throw new PlainError(shownErrorOf(body) ?? { error: body.message, agent: null }, body.code)
      }
      throw brandRequestError(response.status, text, path)
    }
    return JSON.parse(text) as Record<string, unknown>
  }

  function parsedObject(text: string): Record<string, unknown> | null {
    try {
      const value: unknown = JSON.parse(text)
      return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : null
    } catch {
      return null
    }
  }

  async function post(path: string, body: unknown): Promise<Record<string, unknown>> {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    return readResult(path, response)
  }

  async function loadSession(id: string): Promise<void> {
    const response = await fetch(`/api/brand/extract/session/${id}`)
    if (!response.ok)
      throw brandRequestError(response.status, await response.text(), m.brand_extract_session_fetch())
    const result = (await response.json()) as {
      session: { url: string | null; title: string | null }
      guide: GuideMeta | null
      rounds: Array<{ round: number; screenshotB64: string }>
    }
    sessionUrl = result.session.url ?? ''
    sessionTitle = result.session.title ?? ''
    guide = result.guide
    screenshotB64 = result.rounds[0]?.screenshotB64 ?? ''
  }

  /** Opens the session, then asks for the first round of three looks. */
  async function begin(
    open: () => Promise<Record<string, unknown>>,
    onPlainError: (shown: ShownError) => void,
  ): Promise<void> {
    busy = true
    error = null
    captureError = null
    uploadError = null
    try {
      const result = await open()
      sessionId = String(result.sessionId)
      sessionTitle = String(result.title ?? '')
      await loadSession(sessionId)
      await propose()
    } catch (err) {
      if (err instanceof PlainError && sessionId === '') onPlainError(err.shown)
      else error = brandShownError(err)
    } finally {
      busy = false
    }
  }

  /** A website: open and measure it, then read its style. The session stays in the address, so nothing is lost. */
  async function startFromUrl(url: string): Promise<void> {
    busy = true
    error = null
    captureError = null
    step = 'open'
    try {
      const result = await post('/api/brand/extract/start', { url })
      sessionId = String(result.sessionId)
      await goto(resolve(`/brand/extract?session=${sessionId}` as '/brand'), { replaceState: true })
      await read()
    } catch (err) {
      if (err instanceof PlainError && sessionId === '') captureError = err.shown
      else error = brandShownError(err)
    } finally {
      busy = false
      step = null
    }
  }

  async function read(): Promise<void> {
    step = 'read'
    await post('/api/brand/extract/read', { sessionId })
    await invalidateAll()
  }

  async function readAgain(): Promise<void> {
    busy = true
    error = null
    try {
      await read()
    } catch (err) {
      error = brandShownError(err)
    } finally {
      busy = false
      step = null
    }
  }

  async function take(styleName: string, without: string[]): Promise<void> {
    busy = true
    error = null
    try {
      const result = await post('/api/brand/extract/accept', { sessionId, name: styleName, without })
      await goto(resolve(`/brand/editor/${String(result.setId)}` as '/brand'))
    } catch (err) {
      error = brandShownError(err)
    } finally {
      busy = false
    }
  }

  function startFromGuide(file: File): Promise<void> {
    const form = new FormData()
    form.append('file', file)
    return begin(
      async () =>
        readResult(
          '/api/brand/extract/guide',
          await fetch('/api/brand/extract/guide', { method: 'POST', body: form }),
        ),
      (shown) => (uploadError = shown),
    )
  }

  async function propose(): Promise<void> {
    const result = await post('/api/brand/extract/propose', { sessionId })
    currentRound = Number(result.round)
    candidates = result.candidates as Candidate[]
    roundJudged = false
  }

  async function retryPropose(): Promise<void> {
    busy = true
    error = null
    try {
      await propose()
      note = ''
    } catch (err) {
      error = brandShownError(err)
    } finally {
      busy = false
    }
  }

  async function judge(chosen: number | null): Promise<void> {
    if (currentRound === null) return
    busy = true
    error = null
    try {
      await post('/api/brand/extract/judge', {
        sessionId,
        round: currentRound,
        chosen,
        ...(note.trim() ? { note: note.trim() } : {}),
      })
      if (chosen !== null) {
        judged = { round: currentRound, chosen, candidate: candidates[chosen] ?? null }
        roundJudged = true
      } else await propose()
      note = ''
    } catch (err) {
      error = brandShownError(err)
    } finally {
      busy = false
    }
  }

  async function accept(): Promise<void> {
    busy = true
    error = null
    try {
      const result = await post('/api/brand/extract/accept', { sessionId, name: name.trim() })
      // The look is a draft now: the next step is adapting it and using it.
      await goto(resolve(`/brand/editor/${String(result.setId)}` as '/brand'))
    } catch (err) {
      error = brandShownError(err)
    } finally {
      busy = false
    }
  }
</script>

<svelte:head>
  <title>{docTitle(m.brand_tab_extract(), m.brand_style_doc_title())}</title>
</svelte:head>

<div class="mt-8 flex w-full flex-col gap-6">
  <header>
    <Heading level={2}>{m.brand_extract_title()}</Heading>
    <Text as="p" tone="muted" class="mt-1">
      {m.brand_extract_intro()}
    </Text>
  </header>

  {#if error}
    <ErrorNotice
      error={error.error}
      agent={error.agent}
      attempted={sessionId
        ? `Extracting a brand style (session ${sessionId})`
        : 'Starting a brand style extraction'}
    />
  {/if}

    {#if !sessionId}
      <SourceOptions
        {busy}
        {captureError}
        {uploadError}
        oncapture={(url) => void startFromUrl(url)}
        onupload={(file) => void startFromGuide(file)}
      />
    {:else}
      {#if shown.title || shown.url}
        <Text as="p" size="small" tone="muted">{[shown.title, shown.url].filter(Boolean).join(' · ')}</Text>
      {/if}

      {#if step}
        <Text as="p" role="status">{step === 'open' ? m.brand_extract_opening() : m.brand_extract_reading()}</Text>
      {/if}

      {#if isSite && site && !step}
        <SiteResult found={site.found} fontCss={site.fontCss} missingFonts={site.missingFonts} suggestedName={host} {busy} {taken} ontake={(styleName, without) => void take(styleName, without)} onagain={() => void readAgain()} />
      {:else if isSite && !busy}
        <Button class="self-start" onclick={() => void readAgain()}>{m.brand_extract_read()}</Button>
      {/if}

      {#if candidates.length > 0 && !roundJudged && !isSite}
        <section class="flex flex-col gap-3">
          <Heading level={3}>{m.brand_extract_round_pick({ round: String(currentRound) })}</Heading>
          <div class="flex flex-row items-stretch gap-4 overflow-x-auto">
            {#each candidates as candidate, index (index)}
              <div class="flex w-96 shrink-0 flex-col gap-2">
                <SpecimenMini title={sessionTitle || m.brand_extract_untitled_site()} {candidate} />
                <Button disabled={busy || candidate.error !== undefined} onclick={() => void judge(index)}>
                  {m.brand_extract_closest()}
                </Button>
              </div>
            {/each}
          </div>
          <div class="flex flex-col gap-2 rounded-xl border border-border p-4">
            <Label for="reject-note">{m.brand_extract_reject_note_label()}</Label>
            <Textarea
              id="reject-note"
              rows={2}
              bind:value={note}
              placeholder={m.brand_extract_reject_note_placeholder()}
            />
            <Button variant="outline" class="self-start" disabled={busy} onclick={() => void judge(null)}>
              {m.brand_extract_reject_round()}
            </Button>
          </div>
        </section>
      {/if}

      {#if !isSite && candidates.length === 0 && !judged && !busy}
        <Button variant="outline" class="self-start" onclick={() => void retryPropose()}>
          {m.brand_extract_propose_now()}
        </Button>
      {/if}

      {#if !isSite && roundJudged && !judged}
        <section class="flex flex-col gap-2">
          <p class="text-sm">{m.brand_extract_round_rejected({ round: String(currentRound) })}</p>
          <Button variant="outline" class="self-start" disabled={busy} onclick={() => void retryPropose()}>
            {m.brand_extract_propose_now()}
          </Button>
        </section>
      {/if}

      {#if judged && !isSite}
        <section class="flex flex-col gap-3 rounded-xl border-2 border-foreground/60 p-4">
          <Heading level={3}>
            {m.brand_extract_chosen_from({ round: String(judged.round), label: judged.candidate?.label ?? m.brand_extract_candidate() })}
          </Heading>
          {#if judged.candidate}
            <SpecimenMini title={sessionTitle || m.brand_extract_untitled_site()} candidate={judged.candidate} />
          {/if}
          <div class="flex flex-col gap-2">
            <Label for="corpus-name">{m.brand_extract_corpus_name()}</Label>
            <Input
              id="corpus-name"
              containerClass="max-w-sm"
              placeholder={m.brand_extract_corpus_name_placeholder()}
              bind:value={name}
            />
            <Button class="self-start" disabled={!canAccept} onclick={() => void accept()}>
              {m.brand_extract_accept()}
            </Button>
          </div>
        </section>
      {/if}

      {#if shown.screenshotB64}
        <section class="flex flex-col gap-2">
          <Heading level={3}>{m.brand_extract_live_capture()}</Heading>
          <img
            class="w-full max-w-3xl rounded-xl border border-border"
            alt={m.brand_extract_captured_site()}
            src={`data:image/jpeg;base64,${shown.screenshotB64}`}
          />
        </section>
      {/if}

      {#if guide}
        {@const guideHref = resolve(`/api/brand/extract/session/${encodeURIComponent(sessionId)}/guide`)}
        <section class="flex flex-col gap-2" data-testid="extract-guide-preview">
          <Heading level={3}>{m.brand_extract_guide_compare()}</Heading>
          {#if guide.mime === 'application/pdf'}
            <iframe
              class="min-h-[70vh] w-full max-w-3xl rounded-xl border border-border"
              title={guide.filename}
              src={guideHref}
            ></iframe>
          {:else}
            <img class="w-full max-w-3xl rounded-xl border border-border" alt={guide.filename} src={guideHref} />
          {/if}
          <a class="text-sm underline" href={guideHref} target="_blank" rel="noopener noreferrer"
            >{m.brand_extract_open_guide({ filename: guide.filename })}</a
          >
        </section>
      {/if}

      {#if candidateCount === 0 && candidates.length > 0 && !roundJudged}
        <ErrorNotice
          error={m.brand_extract_all_invalid()}
          attempted={`Proposing three brand styles (brand.extract_propose, session ${sessionId}, round ${currentRound}): the model's candidates all failed validation`}
        />
      {/if}
    {/if}
</div>
