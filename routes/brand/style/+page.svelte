<script lang="ts">
  import type { load } from './+page.server'
  import {
    Badge,
    Button,
    Card,
    CopyButton,
    docTitle,
    Empty,
    ErrorNotice,
    goto,
    Heading,
    Item,
    PillTabs,
    resolve,
    SectionHeader,
    Text,
    uiLocale,
    type ShownError,
  } from 'eigen-sdk/official/ui'
  import type { PageProps } from 'eigen-sdk/official/ui/types'
  import { designApi, type DesignApi } from '../../../design/design-api'
  import { canvasOf, colorLabel, drawn, fontNameOf, layoutCanvas, layoutEmail, partPreview, partsToShow, wordsFor } from '../../../design/view'
  import { socialFormat, type SocialFormatId } from '../../../social/types'
  import Frame from '../../../ui/design/frame.svelte'
  import { formatTabs } from '../../../ui/design/labels'
  import Piece from '../../../ui/design/piece.svelte'
  import Swatch from '../../../ui/design/swatch.svelte'
  import TypeSample from '../../../ui/design/type-sample.svelte'
  import { m } from '../../../ui/m'
  import PreviewFonts from '../../../ui/preview-fonts.svelte'
  import { brandShownError } from '../brand-errors'

  /**
   * Brand › Design system: what the company's posts, emails and print pieces are made of, to look at and to
   * change. Any assistant connected to the workspace reads the same thing (brand.design_get). The app keeps its
   * own look whatever is chosen here (owner, 2026-12-22).
   */
  let { data, api = designApi(m.brand_design_what()) }: { data: PageProps<typeof load>['data']; api?: DesignApi } = $props()

  let format = $state<SocialFormatId>('portrait')
  let busy = $state(false)
  let error = $state<ShownError | null>(null)

  const view = $derived(data.view)
  const size = $derived(socialFormat(format))
  const posts = $derived(view?.design.layouts.filter((l) => l.channel === 'canvas') ?? [])
  const emails = $derived(view?.design.layouts.filter((l) => l.channel === 'email') ?? [])
  const parts = $derived(partsToShow(view?.design.parts ?? []).filter((p) => p.channel === 'canvas'))
  const shownRules = $derived(view?.design.rules.filter((r) => r.example) ?? [])
  const rules = $derived([
    { kind: 'do' as const, title: m.brand_design_always(), list: view?.design.rules.filter((r) => r.kind === 'do' && !r.example) ?? [] },
    { kind: 'dont' as const, title: m.brand_design_never(), list: view?.design.rules.filter((r) => r.kind === 'dont' && !r.example) ?? [] },
  ])
  const day = (iso: string) => new Date(iso).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short', year: 'numeric' })

  /** Every change happens in a draft: a copy of the one in use, of an earlier version, or a first one. */
  async function edit(make: () => Promise<string>): Promise<void> {
    busy = true
    error = null
    try {
      const id = await make()
      await goto(resolve(`/brand/editor/${id}` as '/brand'))
    } catch (err) {
      error = brandShownError(err)
    } finally {
      busy = false
    }
  }
  const adapt = (setId?: string) => edit(async () => (await api.adapt(setId)).id)
  const start = () => edit(async () => (await api.start(m.brand_design_first_name())).setId)
</script>

<svelte:head>
  <title>{docTitle(m.brand_design_heading(), m.brand_style_doc_title())}</title>
</svelte:head>

<PreviewFonts css={view?.fontCss ?? ''} />

{#snippet versions(title: string, list: typeof data.drafts, testid: string, action: (id: string) => { label: string; href?: string; onclick?: () => void })}
  {#if list.length > 0}
    <section class="flex flex-col gap-3" data-testid={testid}>
      <Heading level={2}>{title}</Heading>
      <Item.Group class="gap-2">
        {#each list as set (set.id)}
          {@const act = action(set.id)}
          <Item.Root variant="outline">
            <Item.Media>
              <span class="flex -space-x-2">
                {#each set.colors as color, i (i)}
                  <span class="size-6 rounded-full border border-border" style:background={color}></span>
                {/each}
              </span>
            </Item.Media>
            <Item.Content>
              <Item.Title>{set.name}</Item.Title>
              <Item.Description>{m.brand_style_draft_changed({ day: day(set.updatedAt) })}</Item.Description>
            </Item.Content>
            <Item.Actions>
              <Button variant="outline" href={act.href} disabled={!act.href && busy} onclick={act.onclick}>{act.label}</Button>
            </Item.Actions>
          </Item.Root>
        {/each}
      </Item.Group>
    </section>
  {/if}
{/snippet}

<div class="@container flex w-full flex-col gap-10 pb-8" data-testid="design-system">
  <div class="flex flex-col gap-3">
    <SectionHeader title={m.brand_design_heading()} description={m.brand_design_intro()}>
      {#snippet actions()}
        {#if view && data.canEdit}
          <Button variant="outline" href={resolve('/brand/extract')}>{m.brand_style_get_new()}</Button>
          <Button disabled={busy} onclick={() => void adapt()} data-testid="style-adapt">{m.brand_design_edit()}</Button>
        {/if}
      {/snippet}
    </SectionHeader>
    {#if view && !view.own}
      <Text as="p" size="small" tone="muted" data-testid="design-derived">{data.canEdit ? m.brand_design_derived() : m.brand_design_derived_member()}</Text>
    {/if}
    {#if error}
      <ErrorNotice error={error.error} agent={error.agent} attempted="Starting a draft of the design system (Brand › Design system)" />
    {/if}
  </div>

  {#if view}
    <section class="flex flex-col gap-3" data-testid="design-colors">
      <Heading level={2}>{m.brand_style_colors()}</Heading>
      <Card.Root>
        <Card.Content>
          <ul class="grid gap-x-6 gap-y-4 @xl:grid-cols-2 @3xl:grid-cols-3">
            {#each view.design.colors as color (color.id)}
              {@const code = colorLabel(view, color.value)}
              <li class="flex items-center gap-3">
                <Swatch value={color.value} cssVars={view.cssVars} />
                <div class="flex min-w-0 flex-col">
                  <span class="flex flex-wrap items-center gap-x-2">
                    <Text class="font-medium">{color.name}</Text>
                    {#if code}<Text size="mono" tone="muted">{code}</Text>{/if}
                  </span>
                  {#if color.use}<Text as="p" size="small" tone="muted">{color.use}</Text>{/if}
                </div>
              </li>
            {/each}
          </ul>
        </Card.Content>
      </Card.Root>
    </section>

    <section class="flex flex-col gap-3" data-testid="design-type">
      <Heading level={2}>{m.brand_design_type()}</Heading>
      <Card.Root>
        <Card.Content>
          <ul class="grid gap-x-8 gap-y-6 @3xl:grid-cols-2">
            {#each view.design.type as type, i (type.id)}
              <li class="flex min-w-0 flex-col gap-2">
                <TypeSample {type} cssVars={view.cssVars} words={wordsFor(view.design, i)} />
                <Text as="p" size="small" tone="muted">
                  {m.brand_design_type_line({ name: type.name, font: fontNameOf(view, type.font), canvas: type.canvas, email: type.email })}{type.use ? ` ${type.use}` : ''}
                </Text>
              </li>
            {/each}
          </ul>
        </Card.Content>
      </Card.Root>
    </section>

    {#if parts.length > 0}
      <section class="flex flex-col gap-3" data-testid="design-parts">
        <div class="flex flex-col gap-0.5">
          <Heading level={2}>{m.brand_design_parts()}</Heading>
          <Text as="p" tone="muted">{m.brand_design_parts_intro()}</Text>
        </div>
        <ul class="grid gap-3 @xl:grid-cols-2 @3xl:grid-cols-3">
          {#each parts as part (part.id)}
            {@const picture = drawn(() => partPreview(view, part), uiLocale())}
            <li class="flex flex-col overflow-hidden rounded-xl border border-border bg-card">
              <div class="h-36 border-b border-border" style:background={view.cssVars['--background']}>
                {#if picture.html}<Frame html={picture.html} title={part.name} class="h-full" />{/if}
              </div>
              <div class="flex flex-col gap-0.5 p-4">
                <span class="flex flex-wrap items-center gap-2">
                  <Text class="font-medium">{part.name}</Text>
                  {#if part.required}<Badge variant="secondary">{m.brand_design_part_always()}</Badge>{/if}
                </span>
                <Text as="p" size="small" tone="muted">{picture.problem ?? part.use}</Text>
              </div>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    {#if posts.length > 0}
      <section class="flex flex-col gap-3" data-testid="design-posts">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex min-w-0 flex-col gap-0.5">
            <Heading level={2}>{m.brand_design_posts()}</Heading>
            <Text as="p" tone="muted">{m.brand_design_posts_intro()}</Text>
          </div>
          <PillTabs role="group" label={m.brand_design_format()} tabs={formatTabs()} current={format} onselect={(id) => (format = id)} />
        </div>
        <ul class="grid grid-cols-2 gap-x-3 gap-y-6 @3xl:grid-cols-4">
          {#each posts as layout (layout.id)}
            {@const picture = drawn(() => layoutCanvas(view, layout, format, undefined, true), uiLocale())}
            <li class="flex min-w-0 flex-col gap-3">
              <div class="overflow-hidden rounded-xl border border-border">
                {#if picture.html}<Piece html={picture.html} width={size.width} height={size.height} title={layout.name} />{/if}
              </div>
              <div class="flex flex-1 flex-col gap-0.5">
                <Text class="font-medium">{layout.name}</Text>
                <Text as="p" size="small" tone="muted">{picture.problem ?? layout.use}</Text>
              </div>
              <Button variant="outline" class="self-start" href={`${resolve('/brand/social' as '/brand')}?layout=${layout.id}`}>{m.brand_design_make_post()}</Button>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    <section class="flex flex-col gap-3" data-testid="design-email">
      <div class="flex flex-col gap-0.5">
        <Heading level={2}>{m.brand_design_email()}</Heading>
        <Text as="p" tone="muted">{emails.length > 0 ? m.brand_design_email_intro() : m.brand_design_email_plain()}</Text>
      </div>
      {#each emails as layout (layout.id)}
        {@const picture = drawn(() => layoutEmail(view, layout), uiLocale())}
        {#if picture.html}
          <div class="overflow-hidden rounded-xl border border-border"><Frame html={picture.html} title={layout.name} fit /></div>
        {:else}
          <Text as="p" size="small" tone="muted">{picture.problem}</Text>
        {/if}
      {/each}
    </section>

    {#if view.design.rules.length > 0}
      <section class="flex flex-col gap-3" data-testid="design-rules">
        <Heading level={2}>{m.brand_design_rules()}</Heading>
        {#if shownRules.length > 0}
          <ul class="grid grid-cols-2 gap-x-3 gap-y-6 @3xl:grid-cols-4">
            {#each shownRules as rule (rule.id)}
              {@const picture = drawn(() => canvasOf(view, rule.example ?? '', 'portrait'), uiLocale())}
              <li class="flex min-w-0 flex-col gap-3">
                <div class="overflow-hidden rounded-xl border border-border">
                  {#if picture.html}<Piece html={picture.html} width={1080} height={1350} title={rule.text} />{/if}
                </div>
                <div class="flex flex-col items-start gap-1">
                  <Badge variant="secondary" dot={rule.kind === 'do' ? 'on' : 'bad'}>{rule.kind === 'do' ? m.brand_design_always() : m.brand_design_never()}</Badge>
                  <Text as="p" size="small">{picture.problem ?? rule.text}</Text>
                </div>
              </li>
            {/each}
          </ul>
        {/if}
        <div class="grid gap-3 @lg:grid-cols-2">
          {#each rules as group (group.kind)}
            {#if group.list.length > 0}
              <Card.Root>
                <Card.Content class="flex flex-col items-start gap-3">
                  <Badge variant="secondary" dot={group.kind === 'do' ? 'on' : 'bad'}>{group.title}</Badge>
                  <ul class="flex flex-col gap-2">
                    {#each group.list as rule (rule.id)}
                      <li><Text as="p">{rule.text}</Text></li>
                    {/each}
                  </ul>
                </Card.Content>
              </Card.Root>
            {/if}
          {/each}
        </div>
      </section>
    {/if}

    <section class="flex flex-col gap-3" data-testid="design-assistant">
      <div class="flex flex-col gap-0.5">
        <Heading level={2}>{m.brand_design_assistant()}</Heading>
        <Text as="p" tone="muted">{m.brand_design_assistant_intro()}</Text>
      </div>
      <Card.Root>
        <Card.Content class="flex flex-col gap-4">
          <ul class="flex flex-col gap-2">
            {#each [m.brand_design_ask_post(), m.brand_design_ask_email()] as ask (ask)}
              <li class="flex items-center justify-between gap-3 rounded-lg bg-muted p-3">
                <Text as="p">{ask}</Text>
                <CopyButton value={ask} label={m.brand_design_copy()} />
              </li>
            {/each}
          </ul>
          <Text as="p" size="small" tone="muted">{m.brand_design_assistant_how()}</Text>
          <Button variant="outline" class="self-start" href={resolve('/settings/api-keys' as '/brand')}>{m.brand_design_connect()}</Button>
        </Card.Content>
      </Card.Root>
    </section>
  {:else}
    <Empty.Root class="border border-dashed" data-testid="style-empty">
      <Empty.Header>
        <Empty.Title>{m.brand_design_empty_title()}</Empty.Title>
        <Empty.Description>{data.canEdit ? m.brand_design_empty_body() : m.brand_design_empty_member()}</Empty.Description>
      </Empty.Header>
      {#if data.canEdit}
        <Empty.Content class="flex-row flex-wrap items-center justify-center">
          <Button variant="outline" disabled={busy} onclick={() => void start()}>{m.brand_design_start()}</Button>
          <Button href={resolve('/brand/extract')}>{m.brand_style_get()}</Button>
        </Empty.Content>
      {/if}
    </Empty.Root>
  {/if}

  {@render versions(m.brand_style_drafts(), data.drafts, 'style-drafts', (id) => ({ label: m.brand_style_draft_open(), href: resolve(`/brand/editor/${id}` as '/brand') }))}
  {@render versions(m.brand_design_earlier(), data.earlier, 'style-earlier', (id) => ({ label: m.brand_design_use_again(), onclick: () => void adapt(id) }))}
</div>
