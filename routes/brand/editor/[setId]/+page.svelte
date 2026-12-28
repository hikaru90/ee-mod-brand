<script lang="ts">
  import { Badge, Button, goto, Heading, Input, invalidateAll, Label, NativeSelect, PillTabs, Text } from 'eigen-sdk/official/ui'
  import type { BrandSeeds } from '../../../../style-format/seeds'
  import type { load } from './+page.server'
  import { converter, formatHex, parse } from 'culori'
  import { resolve } from 'eigen-sdk/official/ui'
  import { ErrorNotice } from 'eigen-sdk/official/ui'
  import type { ShownError } from 'eigen-sdk/official/ui'
  import type { PageProps } from 'eigen-sdk/official/ui/types'
  import { m } from '../../../../ui/m'
  import PreviewFonts from '../../../../ui/preview-fonts.svelte'
  import { docTitle } from 'eigen-sdk/official/ui'
  import Specimen from '../../../../specimen/Specimen.svelte'
  import {
    SECTION_DRIVERS,
    type SpecimenSectionId,
  } from '../../../../style-format/drivers'
  import { brandRequestError, brandShownError } from '../../brand-errors'
  import DesignEditor from './design-editor.svelte'

  /**
   * The editor of a draft: its design system (design-editor.svelte), and the colours and fonts under it
   * (phase-2d M6, V8): draft specimen canvas + token panel.
   * Every write goes through brand.visual_set_update (human-only, draft-only):
   * seed edits re-expand deterministically, resolved-value edits pin. No
   * drag/layout manipulation, no LLM. Highlight logic is pure $derived +
   * handlers over style-format/drivers.ts.
   */

  type VisualSet = {
    id: string
    status: string
    name: string
    seeds: BrandSeeds | null
    cssVars: Record<string, string>
    darkCssVars: Record<string, string> | null
    pins: Record<string, string>
  }

  let { data }: { data: PageProps<typeof load>['data'] } = $props()

  let set = $state<VisualSet>($state.snapshot(data.set) as unknown as VisualSet)
  let seedForm = $state<BrandSeeds | null>(set.seeds ? $state.snapshot(set.seeds) : null)
  let part = $state<'design' | 'basics'>('design')
  let dark = $state(false)
  let selectedSection = $state<SpecimenSectionId | null>(null)
  let busy = $state(false)
  let error = $state<ShownError | null>(null)

  // Core resolved roles edited directly (each write pins the value, V3).
  const RESOLVED_COLOR_ROLES = [
    'background',
    'foreground',
    'primary',
    'primary-foreground',
    'secondary',
    'muted',
    'accent',
    'border',
    'ring',
    'card',
  ] as const

  const COLOR_LABELS: Record<(typeof RESOLVED_COLOR_ROLES)[number], () => string> = {
    background: m.brand_style_color_background,
    foreground: m.brand_style_color_text,
    primary: m.brand_style_color_primary,
    'primary-foreground': m.brand_editor_color_on_primary,
    secondary: m.brand_style_color_secondary,
    muted: m.brand_editor_color_muted,
    accent: m.brand_style_color_accent,
    border: m.brand_editor_color_border,
    ring: m.brand_editor_color_ring,
    card: m.brand_editor_color_card,
  }

  const RESOLVED_FONTS = [
    { token: '--font-sans', label: m.brand_editor_font_sans },
    { token: '--font-display', label: m.brand_editor_font_display },
    { token: '--font-mono', label: m.brand_editor_font_mono },
  ] as const

  const CONTROLLED = new Set<string>([
    ...RESOLVED_COLOR_ROLES.map((role) => `--${role}`),
    '--radius',
    ...RESOLVED_FONTS.map((font) => font.token),
  ])

  const toOklch = converter('oklch')

  function round(n: number, digits: number): number {
    const f = 10 ** digits
    return Math.round(n * f) / f
  }

  function colorComponents(value: string): { l: number; c: number; h: number } | null {
    const parsed = parse(value.trim())
    if (!parsed) return null
    const color = toOklch(parsed)
    if (!color) return null
    // Achromatic colors omit c/h — 0 is the mathematically correct component.
    return { l: round(color.l ?? 0, 4), c: round(color.c ?? 0, 4), h: round(color.h ?? 0, 2) }
  }

  function hexOf(value: string): string {
    const color = parse(value.trim())
    return color ? formatHex(color) : '#808080'
  }

  function oklchStringOf(hex: string): string {
    const components = colorComponents(hex)
    if (!components) throw new Error(`unparseable color: ${hex}`)
    return `oklch(${components.l} ${components.c} ${components.h})`
  }

  function seedHexOf(components: BrandSeeds['seedColor']): string {
    return formatHex({ mode: 'oklch', l: components.l, c: components.c, h: components.h })
  }

  function isPinned(token: string): boolean {
    return set.pins[token] !== undefined
  }

  function isHighlighted(token: string): boolean {
    return selectedSection !== null && SECTION_DRIVERS[selectedSection].includes(token)
  }

  async function post(path: string, body: unknown): Promise<Record<string, unknown>> {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const text = await response.text()
    if (!response.ok) throw brandRequestError(response.status, text, path)
    return JSON.parse(text) as Record<string, unknown>
  }

  const fontsOf = (s: VisualSet) => RESOLVED_FONTS.map((f) => s.cssVars[f.token] ?? '').join('|')

  async function send(body: Record<string, unknown>): Promise<void> {
    busy = true
    error = null
    const fontsBefore = fontsOf(set)
    try {
      const result = (await post(`/api/brand/visual-sets/${set.id}/update`, body)) as VisualSet
      set = result
      if (set.seeds) seedForm = $state.snapshot(set.seeds)
      // A new typeface is loaded by the page's own load (server/preview-fonts.ts).
      if (fontsOf(set) !== fontsBefore) await invalidateAll()
    } catch (err) {
      error = brandShownError(err)
    } finally {
      busy = false
    }
  }

  /** The draft becomes the company's style (Material, Social, emails); back to Brand › Style. */
  async function use(): Promise<void> {
    busy = true
    error = null
    try {
      await post(`/api/brand/visual-sets/${set.id}/use`, {})
      await goto(resolve('/brand/style' as '/brand'))
    } catch (err) {
      error = brandShownError(err)
    } finally {
      busy = false
    }
  }

  function applyResolved(token: string, value: string): void {
    void send({ cssVarsPatch: { [token]: value } })
  }

  function clearPin(token: string): void {
    void send({ clearPins: [token] })
  }

  function applySeeds(): void {
    if (!seedForm) return
    void send({ seedsPatch: seedForm })
  }

  function selectSection(section: SpecimenSectionId): void {
    selectedSection = section
    const first = SECTION_DRIVERS[section].find((token) => CONTROLLED.has(token))
    if (first) document.getElementById(`ctl${first}`)?.scrollIntoView({ block: 'center' })
  }

  function scrollToControl(token: string): void {
    document.getElementById(`ctl${token}`)?.scrollIntoView({ block: 'center' })
  }
</script>

<svelte:head>
  <title>{docTitle(m.brand_editor_doc_title({ name: set.name }), m.brand_style_doc_title())}</title>
</svelte:head>

<PreviewFonts css={data.fontCss} />

{#snippet valueRow(token: string, label: string, color: boolean)}
  {@const value = set.cssVars[token] ?? ''}
  <div
    id={`ctl${token}`}
    class="flex items-center gap-2 rounded-md p-1"
    class:highlighted={isHighlighted(token)}
  >
    <Label for={`val${token}`} class="w-28 shrink-0" title={token}>{label}</Label>
    {#if color && colorComponents(value)}
      <input
        type="color"
        class="h-8 w-9 shrink-0 cursor-pointer"
        aria-label={m.brand_editor_pick_color({ name: label })}
        value={hexOf(value)}
        onchange={(e) => applyResolved(token, oklchStringOf(e.currentTarget.value))}
      />
    {/if}
    <Input
      id={`val${token}`}
      dictation={false}
      class="flex-1"
      {value}
      onchange={(e) => applyResolved(token, e.currentTarget.value.trim())}
    />
    {#if isPinned(token)}
      <Button variant="ghost" size="xs" disabled={busy} title={m.brand_editor_pinned()} onclick={() => clearPin(token)}>
        {m.brand_editor_clear()}
      </Button>
    {/if}
  </div>
{/snippet}

<!-- Fills the shell's content pane (flex-1), never the viewport: min-h-dvh
     inside the pane overflowed it by the top bar's height (Contribute df2f73e7). -->
<div class="@container flex flex-1 flex-col">
  <header class="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3">
    <Button variant="ghost" href={resolve('/brand/style' as '/brand')}>{m.brand_editor_back()}</Button>
    <Label for="style-name" class="sr-only">{m.brand_editor_name()}</Label>
    <Input
      id="style-name"
      dictation={false}
      class="w-56"
      value={set.name}
      onchange={(e) => {
        const name = e.currentTarget.value.trim()
        if (name.length > 0 && name !== set.name) void send({ name })
      }}
    />
    <Badge variant="secondary">{m.brand_editor_draft()}</Badge>
    <PillTabs
      role="group"
      label={m.brand_editor_part()}
      tabs={[
        { id: 'design' as const, label: m.brand_design_heading() },
        { id: 'basics' as const, label: m.brand_editor_basics() },
      ]}
      current={part}
      onselect={(id) => (part = id)}
    />
    <div class="flex flex-wrap items-center gap-2 @3xl:ml-auto">
      {#if part === 'basics'}
        <Button variant="outline" aria-pressed={dark} onclick={() => (dark = !dark)}>
          {dark ? m.brand_editor_dark_preview() : m.brand_editor_light_preview()}
        </Button>
      {/if}
      <Button disabled={busy} onclick={() => void use()} data-testid="style-use">{m.brand_editor_use()}</Button>
    </div>
    <Text as="p" size="small" tone="muted" class="basis-full">{m.brand_editor_use_hint()}</Text>
  </header>

  {#if error}
    <ErrorNotice
      error={error.error}
      agent={error.agent}
      attempted={`Editing the visual set ${set.id} in the brand editor`}
    />
  {/if}

  {#if part === 'design'}
    <DesignEditor view={{ ...data.view, cssVars: set.cssVars }} files={data.files} />
  {:else}
  <div class="flex min-h-0 flex-1 flex-col @4xl:flex-row">
    <div class="min-w-0 flex-1 p-4">
      <Specimen
        cssVars={set.cssVars}
        darkCssVars={set.darkCssVars}
        {dark}
        brandName={set.name}
        onsectionclick={selectSection}
      />
    </div>

    <aside class="flex w-full shrink-0 flex-col gap-6 border-t border-border p-4 @4xl:w-96 @4xl:overflow-y-auto @4xl:border-t-0 @4xl:border-l">
      {#if selectedSection}
        <div class="flex flex-col gap-2 rounded-xl border border-warning/35 bg-warning/10 p-4">
          <Heading level={3}>{m.brand_editor_driven_by({ section: selectedSection })}</Heading>
          <ul class="flex flex-wrap gap-1">
            {#each SECTION_DRIVERS[selectedSection] as token (token)}
              <li>
                {#if CONTROLLED.has(token)}
                  <Button variant="outline" size="xs" class="font-mono underline" onclick={() => scrollToControl(token)}>
                    {token}
                  </Button>
                {:else}
                  <Badge variant="muted" class="font-mono">{token}</Badge>
                {/if}
              </li>
            {/each}
          </ul>
        </div>
      {/if}

      <section class="flex flex-col gap-3">
        <Heading level={3}>{m.brand_editor_seeds()}</Heading>
        {#if seedForm}
          <p class="text-xs text-muted-foreground">
            {m.brand_editor_seeds_hint()}
          </p>

          <div class="flex flex-col gap-2">
            <span class="text-sm font-medium">{m.brand_editor_seed_color()}</span>
            <div class="flex flex-wrap items-center gap-2">
              <input
                type="color"
                class="h-8 w-10 cursor-pointer"
                value={seedHexOf(seedForm.seedColor)}
                onchange={(e) => {
                  const components = colorComponents(e.currentTarget.value)
                  if (components && seedForm) {
                    seedForm.seedColor = components
                    applySeeds()
                  }
                }}
              />
              <label class="flex items-center gap-1.5 text-xs">{m.brand_editor_lightness_short()}
                <Input
                  type="number"
                  class="w-20"
                  min="0"
                  max="1"
                  step="0.01"
                  bind:value={seedForm.seedColor.l}
                />
              </label>
              <label class="flex items-center gap-1.5 text-xs">{m.brand_editor_chroma_short()}
                <Input
                  type="number"
                  class="w-20"
                  min="0"
                  max="0.4"
                  step="0.005"
                  bind:value={seedForm.seedColor.c}
                />
              </label>
              <label class="flex items-center gap-1.5 text-xs">{m.brand_editor_hue_short()}
                <Input
                  type="number"
                  class="w-20"
                  min="0"
                  max="360"
                  step="1"
                  bind:value={seedForm.seedColor.h}
                />
              </label>
            </div>

            <label class="flex items-center justify-between gap-2 text-sm">{m.brand_editor_neutral_tint_hue()}
              <Input
                type="number"
                class="w-24"
                min="0"
                max="360"
                step="1"
                bind:value={seedForm.neutralTintHue}
              />
            </label>

            <label class="flex items-center justify-between gap-2 text-sm">{m.brand_editor_radius_base()}
              <Input
                dictation={false}
                class="w-24"
                bind:value={seedForm.radiusBase}
              />
            </label>

            <span class="text-sm font-medium">{m.brand_editor_base_size()}</span>
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <label class="flex items-center gap-1.5 text-xs">{m.brand_editor_min()}
                <Input
                  type="number"
                  class="w-20"
                  min="1"
                  step="1"
                  bind:value={seedForm.fluidScale.baseSize.min}
                />
              </label>
              <label class="flex items-center gap-1.5 text-xs">{m.brand_editor_max()}
                <Input
                  type="number"
                  class="w-20"
                  min="1"
                  step="1"
                  bind:value={seedForm.fluidScale.baseSize.max}
                />
              </label>
            </div>

            <span class="text-sm font-medium">{m.brand_editor_scale_ratio()}</span>
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <label class="flex items-center gap-1.5 text-xs">{m.brand_editor_min()}
                <Input
                  type="number"
                  class="w-24"
                  min="1.01"
                  step="0.001"
                  bind:value={seedForm.fluidScale.scaleRatio.min}
                />
              </label>
              <label class="flex items-center gap-1.5 text-xs">{m.brand_editor_max()}
                <Input
                  type="number"
                  class="w-24"
                  min="1.01"
                  step="0.001"
                  bind:value={seedForm.fluidScale.scaleRatio.max}
                />
              </label>
            </div>

            <span class="text-sm font-medium">{m.brand_editor_fonts()}</span>
            <label class="flex items-center justify-between gap-2 text-sm">{m.brand_editor_font_primary()}
              <Input
                dictation={false}
                class="w-48"
                bind:value={seedForm.fonts.fontPrimary}
              />
            </label>
            <label class="flex items-center justify-between gap-2 text-sm">{m.brand_editor_font_secondary()}
              <Input
                dictation={false}
                class="w-48"
                bind:value={seedForm.fonts.fontSecondary}
              />
            </label>
            <label class="flex items-center justify-between gap-2 text-sm">{m.brand_editor_font_mono()}
              <Input
                dictation={false}
                class="w-48"
                bind:value={seedForm.fonts.fontMono}
              />
            </label>

            <label class="flex items-center justify-between gap-2 text-sm">{m.brand_editor_chroma_curve()}
              <NativeSelect
                containerClass="w-40"
                value={seedForm.chromaCurve}
                onchange={(e) =>
                  (seedForm!.chromaCurve = e.currentTarget.value as BrandSeeds['chromaCurve'])}
              >
                <option value="tailwind">{m.brand_editor_curve_tailwind()}</option>
                <option value="flat">{m.brand_editor_option_flat()}</option>
                <option value="muted">{m.brand_editor_curve_muted()}</option>
              </NativeSelect>
            </label>

            <label class="flex items-center justify-between gap-2 text-sm">{m.brand_editor_shape_character()}
              <NativeSelect
                containerClass="w-40"
                value={seedForm.shapeCharacter}
                onchange={(e) =>
                  (seedForm!.shapeCharacter = e.currentTarget
                    .value as BrandSeeds['shapeCharacter'])}
              >
                <option value="sharp">{m.brand_editor_shape_sharp()}</option>
                <option value="soft">{m.brand_editor_shape_soft()}</option>
                <option value="pill">{m.brand_editor_shape_pill()}</option>
                <option value="squircle">{m.brand_editor_shape_squircle()}</option>
              </NativeSelect>
            </label>

            <label class="flex items-center justify-between gap-2 text-sm">{m.brand_editor_elevation()}
              <NativeSelect
                containerClass="w-40"
                value={seedForm.elevation}
                onchange={(e) =>
                  (seedForm!.elevation = e.currentTarget.value as BrandSeeds['elevation'])}
              >
                <option value="flat">{m.brand_editor_option_flat()}</option>
                <option value="subtle">{m.brand_editor_elevation_subtle()}</option>
                <option value="layered">{m.brand_editor_elevation_layered()}</option>
              </NativeSelect>
            </label>

            <label class="flex items-center justify-between gap-2 text-sm">{m.brand_editor_motion_personality()}
              <NativeSelect
                containerClass="w-40"
                value={seedForm.motionPersonality}
                onchange={(e) =>
                  (seedForm!.motionPersonality = e.currentTarget
                    .value as BrandSeeds['motionPersonality'])}
              >
                <option value="productive">{m.brand_editor_motion_productive()}</option>
                <option value="expressive">{m.brand_editor_motion_expressive()}</option>
              </NativeSelect>
            </label>

            <label class="flex items-center justify-between gap-2 text-sm">{m.brand_editor_grain()}
              <span class="flex items-center gap-2">
                <input type="range" min="0" max="1" step="0.01" bind:value={seedForm.grain} />
                <span class="w-10 text-right font-mono text-xs">{seedForm.grain}</span>
              </span>
            </label>

            <Button class="self-start" disabled={busy} onclick={applySeeds}>
              {busy ? m.brand_extract_working() : m.brand_editor_apply_seeds()}
            </Button>
          </div>
        {:else}
          <p class="text-sm text-muted-foreground">
            {m.brand_editor_no_seeds()}
          </p>
        {/if}
      </section>

      <section class="flex flex-col gap-2">
        <Heading level={3}>{m.brand_editor_resolved_values()}</Heading>
        <p class="text-xs text-muted-foreground">
          {m.brand_editor_resolved_hint()}
        </p>
        {#each RESOLVED_COLOR_ROLES as role (role)}
          {@render valueRow(`--${role}`, COLOR_LABELS[role](), true)}
        {/each}
        {@render valueRow('--radius', m.brand_editor_radius_base(), false)}
        {#each RESOLVED_FONTS as font (font.token)}
          {@render valueRow(font.token, font.label(), false)}
        {/each}
      </section>
    </aside>
  </div>
  {/if}
</div>

<style>
  .highlighted {
    background: color-mix(in srgb, var(--warning) 18%, transparent);
  }
</style>
