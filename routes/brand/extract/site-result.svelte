<script lang="ts">
  import { Button, Card, Heading, Input, Label, PillTabs, Text, uiLocale } from 'eigen-sdk/official/ui'
  import Undo from '@lucide/svelte/icons/undo-2'
  import X from '@lucide/svelte/icons/x'
  import { colorLabel, drawn, fontNameOf, layoutCanvas, partPreview, type DesignView } from '../../../design/view'
  import { KEPT, leaveOut } from '../../../extract/site/build'
  import type { SiteStyle } from '../../../extract/site/types'
  import { socialFormat, type SocialFormatId } from '../../../social/types'
  import Frame from '../../../ui/design/frame.svelte'
  import { formatTabs } from '../../../ui/design/labels'
  import Piece from '../../../ui/design/piece.svelte'
  import Swatch from '../../../ui/design/swatch.svelte'
  import TypeSample from '../../../ui/design/type-sample.svelte'
  import { m } from '../../../ui/m'
  import PreviewFonts from '../../../ui/preview-fonts.svelte'

  /**
   * What the extraction read off a website, all of it: logo, colours, fonts, parts, shape and the first posts,
   * drawn the way they will be used. Whatever doesn't belong to the brand is left out here; what is built from
   * it goes along, and one click brings it back.
   */
  let {
    found,
    fontCss,
    missingFonts,
    suggestedName,
    busy,
    taken = false,
    ontake,
    onagain,
  }: {
    found: SiteStyle
    fontCss: string
    /** Typefaces of the site this server has no files for. */
    missingFonts: string[]
    suggestedName: string
    busy: boolean
    /** It is a draft already. */
    taken?: boolean
    ontake: (name: string, without: string[]) => void
    onagain: () => void
  } = $props()

  // svelte-ignore state_referenced_locally
  let name = $state(suggestedName)
  let without = $state<string[]>([])
  let format = $state<SocialFormatId>('portrait')

  const style = $derived(leaveOut(found, without))
  const view = $derived<DesignView>({
    setId: '',
    name,
    own: true,
    cssVars: style.cssVars,
    design: style.design,
    fontCss,
    assets: Object.fromEntries(Object.entries(style.pictures).map(([id, png]) => [id, `data:image/png;base64,${png}`])),
  })
  const size = $derived(socialFormat(format))
  const logo = $derived(style.design.parts.find((p) => p.id === 'logo'))
  const parts = $derived(style.design.parts.filter((p) => p.id !== 'logo' && !/-icon-\d+$/.test(p.id)))
  /** The logo in the light letters of dark areas; a picture of a logo has its colours already. */
  const onDark = $derived(Object.keys(style.pictures).length === 0 ? { ...view, design: { ...style.design, css: `${style.design.css}\n.canvas{color:var(--primary-foreground)}` } } : null)
  /** Each text size shows the kind of words it is for: a headline, a paragraph, a button. */
  const statement = $derived(style.design.layouts.find((l) => l.id === 'statement')?.slots ?? [])
  const wordsOf = (id: string) =>
    (id === 'label' ? style.design.parts.find((p) => p.id === 'pill')?.slots[0] : statement.find((s) => s.id === (id === 'text' ? 'text' : 'headline')))?.sample ?? ''
  /** Tall parts get the room they need. */
  const TALL: Record<string, string> = { highlight: 'min-h-80', dark: 'min-h-72' }
  const nameOf = (id: string) => found.design.colors.find((c) => c.id === id)?.name ?? found.design.parts.find((p) => p.id === id)?.name ?? id
  const px = (n: number) => `${n} px`
  const shape = $derived([
    { id: 'corners', label: m.brand_extract_corners(), value: found.shape.corners.map((c) => (c >= 999 ? m.brand_extract_round() : px(c))).join(', ') || m.brand_extract_square() },
    ...(found.shape.inside === null ? [] : [{ id: 'inside', label: m.brand_extract_space_inside(), value: px(found.shape.inside) }]),
    ...(found.shape.between === null ? [] : [{ id: 'between', label: m.brand_extract_space_between(), value: px(found.shape.between) }]),
    ...(found.shape.iconStroke === null ? [] : [{ id: 'icons', label: m.brand_extract_icons(), value: m.brand_extract_icon_lines({ px: found.shape.iconStroke }) }]),
  ])
</script>

<PreviewFonts css={fontCss} />

{#snippet out(id: string)}
  {#if !KEPT.includes(id) && !taken}
    <Button variant="ghost" size="icon-xs" aria-label={m.brand_extract_leave_out({ name: nameOf(id) })} title={m.brand_extract_leave_out({ name: nameOf(id) })} onclick={() => (without = [...without, id])}>
      <X />
    </Button>
  {/if}
{/snippet}

<div class="@container flex w-full flex-col gap-8" data-testid="site-result">
  {#if !taken}
    <Card.Root>
      <Card.Content class="flex flex-col gap-3">
        <Label for="style-name">{m.brand_extract_corpus_name()}</Label>
        <div class="flex flex-wrap items-center gap-2">
          <Input id="style-name" containerClass="max-w-sm min-w-48 flex-1" bind:value={name} />
          <Button disabled={busy || name.trim() === ''} onclick={() => ontake(name.trim(), without)}>{m.brand_extract_accept()}</Button>
          <Button variant="outline" disabled={busy} onclick={onagain}>{m.brand_extract_read_again()}</Button>
        </div>
        <Text as="p" size="small" tone="muted">{m.brand_extract_take_hint()}</Text>
        {#if without.length > 0}
          <div class="flex flex-wrap items-center gap-2" data-testid="left-out">
            <Text size="small" tone="muted">{m.brand_extract_left_out()}</Text>
            {#each without as id (id)}
              <Button variant="outline" size="xs" aria-label={m.brand_extract_put_back({ name: nameOf(id) })} onclick={() => (without = without.filter((x) => x !== id))}>
                <Undo />{nameOf(id)}
              </Button>
            {/each}
          </div>
        {/if}
      </Card.Content>
    </Card.Root>
  {/if}

  {#if logo}
    <section class="flex flex-col gap-3">
      <Heading level={3}>{m.brand_extract_logo()}</Heading>
      <div class="grid gap-3 @xl:grid-cols-2">
        <div class="h-36 overflow-hidden rounded-xl border border-border" style:background={view.cssVars['--background']}>
          <Frame html={partPreview(view, logo)} title={logo.name} class="h-full" />
        </div>
        {#if onDark}
          <div class="h-36 overflow-hidden rounded-xl border border-border" style:background={view.cssVars['--primary']}>
            <Frame html={partPreview(onDark, logo)} title={logo.name} class="h-full" />
          </div>
        {/if}
      </div>
    </section>
  {/if}

  <section class="flex flex-col gap-3" data-testid="site-colors">
    <Heading level={3}>{m.brand_style_colors()}</Heading>
    <Card.Root>
      <Card.Content>
        <ul class="grid gap-x-6 gap-y-4 @xl:grid-cols-2 @3xl:grid-cols-3">
          {#each style.design.colors as color (color.id)}
            <li class="flex items-center gap-3">
              <Swatch value={color.value} cssVars={view.cssVars} />
              <div class="flex min-w-0 flex-1 flex-col">
                <span class="flex flex-wrap items-center gap-x-2">
                  <Text class="font-medium">{color.name}</Text>
                  <Text size="mono" tone="muted">{colorLabel(view, color.value)}</Text>
                </span>
                <Text as="p" size="small" tone="muted">{color.use}</Text>
              </div>
              {@render out(color.id)}
            </li>
          {/each}
        </ul>
      </Card.Content>
    </Card.Root>
  </section>

  <section class="flex flex-col gap-3" data-testid="site-fonts">
    <Heading level={3}>{m.brand_extract_fonts()}</Heading>
    {#if missingFonts.length > 0}
      <Text as="p" tone="muted">{m.brand_extract_fonts_missing({ fonts: missingFonts.join(', ') })}</Text>
    {/if}
    <Card.Root>
      <Card.Content>
        <ul class="grid gap-x-8 gap-y-6 @3xl:grid-cols-2">
          {#each style.design.type as type (type.id)}
            <li class="flex min-w-0 flex-col gap-2">
              <TypeSample {type} cssVars={view.cssVars} words={wordsOf(type.id)} />
              <Text as="p" size="small" tone="muted">{type.name}: {fontNameOf(view, type.font)}. {type.use}</Text>
            </li>
          {/each}
        </ul>
      </Card.Content>
    </Card.Root>
  </section>

  <section class="flex flex-col gap-3" data-testid="site-parts">
    <Heading level={3}>{m.brand_design_parts()}</Heading>
    <ul class="grid gap-3 @xl:grid-cols-2 @3xl:grid-cols-3">
      {#each parts as part (part.id)}
        {@const picture = drawn(() => partPreview(view, part), uiLocale())}
        <li class="flex flex-col overflow-hidden rounded-xl border border-border bg-card {part.id === 'highlight' ? '@xl:row-span-2' : ''}">
          <div class="border-b border-border flex-1 {TALL[part.id] ?? 'min-h-52'}" style:background={view.cssVars['--background']}>
            {#if picture.html}<Frame html={picture.html} title={part.name} class="h-full" />{/if}
          </div>
          <div class="flex items-center gap-3 p-4">
            <div class="flex min-w-0 flex-1 flex-col gap-0.5">
              <Text class="font-medium">{part.name}</Text>
              <Text as="p" size="small" tone="muted">{picture.problem ?? part.use}</Text>
            </div>
            {@render out(part.id)}
          </div>
        </li>
      {/each}
    </ul>
  </section>

  <section class="flex flex-col gap-3">
    <Heading level={3}>{m.brand_extract_shape()}</Heading>
    <Card.Root>
      <Card.Content>
        <dl class="grid gap-x-6 gap-y-3 @xl:grid-cols-2">
          {#each shape as row (row.id)}
            <div class="flex items-center justify-between gap-3">
              <dt><Text tone="muted">{row.label}</Text></dt>
              <dd><Text>{row.value}</Text></dd>
            </div>
          {/each}
        </dl>
      </Card.Content>
    </Card.Root>
  </section>

  <section class="flex flex-col gap-3" data-testid="site-posts">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <Heading level={3}>{m.brand_extract_posts()}</Heading>
      <PillTabs role="group" label={m.brand_design_format()} tabs={formatTabs()} current={format} onselect={(id) => (format = id)} />
    </div>
    <ul class="grid grid-cols-2 gap-x-3 gap-y-6 @3xl:grid-cols-3">
      {#each style.design.layouts as layout (layout.id)}
        {@const picture = drawn(() => layoutCanvas(view, layout, format), uiLocale())}
        <li class="flex min-w-0 flex-col gap-3">
          <div class="overflow-hidden rounded-xl border border-border">
            {#if picture.html}<Piece html={picture.html} width={size.width} height={size.height} title={layout.name} />{/if}
          </div>
          <Text class="font-medium">{layout.name}</Text>
        </li>
      {/each}
    </ul>
  </section>
</div>
