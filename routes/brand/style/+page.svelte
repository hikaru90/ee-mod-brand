<script lang="ts">
  import type { load } from './+page.server'
  import {
    Button,
    docTitle,
    Empty,
    ErrorNotice,
    goto,
    Heading,
    Item,
    PillTabs,
    resolve,
    Text,
    uiLocale,
    type ShownError,
  } from 'eigen-sdk/official/ui'
  import type { PageProps } from 'eigen-sdk/official/ui/types'
  import Specimen from '../../../specimen/Specimen.svelte'
  import { m } from '../../../ui/m'
  import PreviewFonts from '../../../ui/preview-fonts.svelte'
  import { brandRequestError, brandShownError } from '../brand-errors'

  /**
   * Brand › Style (owner, 2026-12-22): the company's brand style, to look at, adapt, or get anew. It dresses
   * Material, Social and emails; the app keeps its own look whatever is chosen here.
   */
  let { data }: { data: PageProps<typeof load>['data'] } = $props()

  let mode = $state<'light' | 'dark'>('light')
  let busy = $state(false)
  let error = $state<ShownError | null>(null)

  const COLORS = [
    { token: '--primary', label: m.brand_style_color_primary },
    { token: '--secondary', label: m.brand_style_color_secondary },
    { token: '--accent', label: m.brand_style_color_accent },
    { token: '--background', label: m.brand_style_color_background },
    { token: '--foreground', label: m.brand_style_color_text },
  ] as const
  const FONTS = [
    { token: '--font-display', label: m.brand_style_font_headlines },
    { token: '--font-sans', label: m.brand_style_font_text },
  ] as const

  const vars = $derived(
    data.style && mode === 'dark' && data.style.darkCssVars
      ? { ...data.style.cssVars, ...data.style.darkCssVars }
      : (data.style?.cssVars ?? {}),
  )
  const colors = $derived(COLORS.filter((c) => vars[c.token]))
  const fonts = $derived(FONTS.filter((f) => vars[f.token]))
  /** A stack's first family, as people know it: `"Inter", sans-serif` → Inter. */
  const familyOf = (stack: string) => (stack.split(',')[0] ?? '').trim().replace(/^["']|["']$/g, '')
  const day = (iso: string) => new Date(iso).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short', year: 'numeric' })

  async function adapt(): Promise<void> {
    busy = true
    error = null
    try {
      const response = await fetch('/api/brand/style/adapt', { method: 'POST' })
      const text = await response.text()
      if (!response.ok) throw brandRequestError(response.status, text, m.brand_style_adapt())
      const draft = JSON.parse(text) as { id: string }
      await goto(resolve(`/brand/editor/${draft.id}` as '/brand'))
    } catch (err) {
      error = brandShownError(err)
    } finally {
      busy = false
    }
  }
</script>

<svelte:head>
  <title>{docTitle(m.brand_style_heading(), m.brand_style_doc_title())}</title>
</svelte:head>

<PreviewFonts css={data.fontCss} />

<div class="mt-8 flex w-full flex-col gap-8">
  <header class="flex flex-wrap items-center justify-between gap-4">
    <div class="flex min-w-0 flex-col gap-1">
      <Heading level={2}>{m.brand_style_heading()}</Heading>
      <Text as="p" tone="muted">{m.brand_style_intro()}</Text>
    </div>
    {#if data.style && data.canEdit}
      <div class="flex flex-wrap items-center gap-2">
        <Button variant="outline" href={resolve('/brand/extract')}>{m.brand_style_get_new()}</Button>
        <Button disabled={busy} onclick={() => void adapt()} data-testid="style-adapt">{m.brand_style_adapt()}</Button>
      </div>
    {/if}
  </header>

  {#if error}
    <ErrorNotice error={error.error} agent={error.agent} attempted="Adapting the brand style (Brand › Style)" />
  {/if}

  {#if data.style}
    <section class="flex flex-col gap-5" data-testid="brand-style">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <Heading level={3} data-testid="style-name">{data.style.name}</Heading>
        {#if data.style.darkCssVars}
          <PillTabs
            role="group"
            label={m.brand_style_preview_mode()}
            tabs={[
              { id: 'light' as const, label: m.brand_style_mode_light() },
              { id: 'dark' as const, label: m.brand_style_mode_dark() },
            ]}
            current={mode}
            onselect={(id) => (mode = id)}
          />
        {/if}
      </div>
      <ul class="flex flex-wrap items-center gap-x-6 gap-y-3" aria-label={m.brand_style_colors()}>
        {#each colors as color (color.token)}
          <li class="flex items-center gap-2">
            <span class="size-8 shrink-0 rounded-full border border-border" style:background={vars[color.token]}></span>
            <Text size="small">{color.label()}</Text>
          </li>
        {/each}
      </ul>
      <dl class="flex flex-wrap items-center gap-x-8 gap-y-3">
        {#each fonts as font (font.token)}
          <div class="flex items-center gap-2">
            <dt><Text size="small" tone="muted">{font.label()}</Text></dt>
            <dd class="type-body" style:font-family={vars[font.token]}>{familyOf(vars[font.token])}</dd>
          </div>
        {/each}
      </dl>
      <div class="overflow-hidden rounded-xl border border-border">
        <Specimen
          cssVars={data.style.cssVars}
          darkCssVars={data.style.darkCssVars}
          dark={mode === 'dark'}
          brandName={data.style.name}
        />
      </div>
    </section>
  {:else}
    <Empty.Root class="border border-dashed" data-testid="style-empty">
      <Empty.Header>
        <Empty.Title>{m.brand_style_empty_title()}</Empty.Title>
        <Empty.Description>{data.canEdit ? m.brand_style_empty_body() : m.brand_style_empty_member()}</Empty.Description>
      </Empty.Header>
      {#if data.canEdit}
        <Empty.Content>
          <Button href={resolve('/brand/extract')}>{m.brand_style_get()}</Button>
        </Empty.Content>
      {/if}
    </Empty.Root>
  {/if}

  {#if data.drafts.length > 0}
    <section class="flex flex-col gap-3" data-testid="style-drafts">
      <Heading level={3}>{m.brand_style_drafts()}</Heading>
      <Item.Group class="gap-2">
        {#each data.drafts as draft (draft.id)}
          <Item.Root variant="outline">
            <Item.Media>
              <span class="flex -space-x-2">
                {#each draft.colors as color, i (i)}
                  <span class="size-6 rounded-full border border-border" style:background={color}></span>
                {/each}
              </span>
            </Item.Media>
            <Item.Content>
              <Item.Title>{draft.name}</Item.Title>
              <Item.Description>{m.brand_style_draft_changed({ day: day(draft.updatedAt) })}</Item.Description>
            </Item.Content>
            <Item.Actions>
              <Button variant="outline" href={resolve(`/brand/editor/${draft.id}` as '/brand')}>{m.brand_style_draft_open()}</Button>
            </Item.Actions>
          </Item.Root>
        {/each}
      </Item.Group>
    </section>
  {/if}
</div>
