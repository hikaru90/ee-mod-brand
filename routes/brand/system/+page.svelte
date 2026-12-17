<script lang="ts">
  import type { load } from './+page.server'
  import * as Alert from '../../../ui/system-kit/alert/index.js'
  import { Badge } from '../../../ui/system-kit/badge/index.js'
  import * as Breadcrumb from '../../../ui/system-kit/breadcrumb/index.js'
  import { Button } from 'eigen-sdk/official/ui'
  import * as Card from '../../../ui/system-kit/card/index.js'
  import { Checkbox } from 'eigen-sdk/official/ui'
  import { Dialog } from 'eigen-sdk/official/ui'
  import { dialogSurfaceClass } from 'eigen-sdk/official/ui'
  import { Input } from 'eigen-sdk/official/ui'
  import { Label } from 'eigen-sdk/official/ui'
  import * as Select from '../../../ui/system-kit/select/index.js'
  import { Switch } from '../../../ui/system-kit/switch/index.js'
  import * as Table from '../../../ui/system-kit/table/index.js'
  import * as Tabs from '../../../ui/system-kit/tabs/index.js'
  import { Textarea } from 'eigen-sdk/official/ui'
  import type { PageProps } from 'eigen-sdk/official/ui/types'
  import { m } from '../../../ui/m'
  import { docTitle } from 'eigen-sdk/official/ui'
  import { cn } from 'eigen-sdk/official/ui'
  import {
    BUTTON_SIZES,
    BUTTON_VARIANTS,
    COLOR_ROLES,
    RADIUS_SAMPLES,
    SHADOW_SAMPLES,
    SYSTEM_SCOPE_ATTR,
    TYPE_SCALE,
    systemScopeCss,
    type TypeStep,
  } from '../../../system/component-set'

  let { data }: { data: PageProps<typeof load>['data'] } = $props()

  /** Page-scoped light/dark: independent of the app theme. */
  let mode = $state<'light' | 'dark'>('light')

  const style = $derived(data.style)
  const scopeCss = $derived(style ? systemScopeCss(style.cssVars, style.darkCssVars) : '')

  const fontClass = { display: 'font-display', sans: 'font-sans', mono: 'font-mono' } as const
  const radiusClass = {
    sm: 'rounded-sm',
    md: 'rounded-md',
    lg: 'rounded-lg',
    xl: 'rounded-xl',
  } as const

  const rows = [
    { name: m.brand_system_row_website, owner: 'Ada', live: true },
    { name: m.brand_system_row_billing, owner: 'Grace', live: false },
    { name: m.brand_system_row_support, owner: 'Linus', live: true },
  ]

  /** Sample names in the current locale. */
  const VARIANT_LABEL: Record<(typeof BUTTON_VARIANTS)[number], () => string> = {
    default: m.brand_editor_font_primary,
    secondary: m.brand_editor_font_secondary,
    outline: m.brand_system_variant_outline,
    ghost: m.brand_system_variant_ghost,
    destructive: m.brand_system_variant_destructive,
  }
  const TYPE_LABEL: Record<TypeStep['id'], () => string> = {
    display: m.brand_editor_font_display,
    h1: () => m.brand_system_type_heading({ n: 1 }),
    h2: () => m.brand_system_type_heading({ n: 2 }),
    h3: () => m.brand_system_type_heading({ n: 3 }),
    h4: () => m.brand_system_type_heading({ n: 4 }),
    body: m.brand_system_type_body,
    small: m.brand_system_type_small,
    mono: m.brand_editor_font_mono,
  }
  /** The mono step's sample is code, the same in every language. */
  const MONO_SAMPLE = 'const brand = tokens.active()'
  const radiusToken = (r: string) => `radius-${r}`

  const section = 'flex flex-col gap-4 border-t border-border py-8'
  const sectionTitle = 'text-xs font-medium tracking-wide text-muted-foreground uppercase'
</script>

<svelte:head>
  <title>{docTitle(m.brand_system_title(), m.brand_style_doc_title())}</title>
  <!-- The active set's fonts load app-wide from the root layout (C3). -->
  {#if style}
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- emitter output over the owner-approved active visual set tokens -->
    {@html `<style>\n${scopeCss}</style>`}
  {/if}
</svelte:head>

<div class="w-full">
  <header class="mt-8 flex min-w-0 flex-wrap items-end justify-between gap-4">
    <div class="flex min-w-0 flex-col gap-1">
      <h2 class="text-base font-semibold tracking-tight">{m.brand_system_title()}</h2>
      <p class="text-sm text-muted-foreground">
        {#if style}
          {m.brand_system_every_component_before()}<span class="text-foreground">{style.name}</span>{m.brand_system_every_component_after()}
        {:else}
          {m.brand_system_components_once_chosen()}
        {/if}
      </p>
    </div>
    {#if style}
      <div
        class="inline-flex rounded-md border border-border p-0.5"
        role="group"
        aria-label={m.brand_system_preview_theme()}
      >
        {#each ['light', 'dark'] as const as option (option)}
          <Button
            size="sm"
            variant={mode === option ? 'default' : 'ghost'}
            aria-pressed={mode === option}
            data-testid="system-mode-{option}"
            onclick={() => (mode = option)}
          >
            {option === 'light' ? m.brand_picker_mode_light() : m.brand_picker_mode_dark()}
          </Button>
        {/each}
      </div>
    {/if}
  </header>

  {#if !style}
    <div
      class="mt-10 flex flex-col items-center gap-4 rounded-lg border border-dashed border-border px-6 py-16 text-center"
      data-testid="system-empty"
    >
      <div class="grid grid-cols-3 gap-1.5" aria-hidden="true">
        {#each [0, 1, 2, 3, 4, 5] as i (i)}
          <span class="size-6 rounded-sm bg-muted" class:bg-foreground={i === 4}></span>
        {/each}
      </div>
      <h2 class="text-lg font-semibold">{m.brand_system_choose_first()}</h2>
      <p class="max-w-sm text-sm text-muted-foreground">
        {m.brand_system_empty_body()}
      </p>
      <Button href="/brand/style">{m.brand_system_choose_style()}</Button>
    </div>
  {:else}
    <div
      {...{ [SYSTEM_SCOPE_ATTR]: mode }}
      class={cn(
        'mt-6 rounded-lg border border-border bg-background px-4 font-sans text-foreground sm:px-8',
        mode === 'dark' && 'dark',
      )}
      data-testid="system-scope"
    >
      <!-- Nav bar -->
      <section class="flex flex-col gap-4 py-8" data-component="nav">
        <h2 class={sectionTitle}>{m.brand_system_section_nav()}</h2>
        <nav
          class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2 text-card-foreground"
          aria-label={m.brand_system_sample_nav()}
        >
          <div class="flex items-center gap-1">
            <span class="mr-3 font-display text-lg">{style.name}</span>
            <Button size="sm" variant="secondary" aria-current="page">{m.brand_system_sample_overview()}</Button>
            <Button size="sm" variant="ghost">{m.brand_system_sample_projects()}</Button>
            <Button size="sm" variant="ghost">{m.brand_system_sample_team()}</Button>
          </div>
          <Breadcrumb.Root>
            <Breadcrumb.List>
              <Breadcrumb.Item
                ><Breadcrumb.Link href="#nav">{m.brand_sample_company()}</Breadcrumb.Link></Breadcrumb.Item
              >
              <Breadcrumb.Separator />
              <Breadcrumb.Item><Breadcrumb.Page>{m.nav_company_brand()}</Breadcrumb.Page></Breadcrumb.Item>
            </Breadcrumb.List>
          </Breadcrumb.Root>
        </nav>
      </section>

      <!-- Typography -->
      <section class={section} data-component="typography">
        <h2 class={sectionTitle}>{m.brand_system_section_typography()}</h2>
        <div class="flex flex-col gap-3">
          {#each TYPE_SCALE as step (step.id)}
            <div class="grid grid-cols-[5.5rem_1fr] items-baseline gap-4">
              <span class="font-mono text-xs text-muted-foreground">{TYPE_LABEL[step.id]()}</span>
              <svelte:element
                this={step.tag}
                class={cn(fontClass[step.font], step.className, 'min-w-0')}
                data-type-step={step.id}
              >
                {step.id === 'mono' ? MONO_SAMPLE : m.brand_system_type_sample()}
              </svelte:element>
            </div>
          {/each}
        </div>
      </section>

      <!-- Buttons -->
      <section class={section} data-component="button">
        <h2 class={sectionTitle}>{m.brand_system_section_buttons()}</h2>
        <div class="flex flex-wrap items-center gap-2">
          {#each BUTTON_VARIANTS as variant (variant)}
            <Button {variant} data-variant={variant}>
              {VARIANT_LABEL[variant]()}
            </Button>
          {/each}
        </div>
        <div class="flex flex-wrap items-center gap-2">
          {#each BUTTON_SIZES as size (size)}
            <Button {size} variant="outline">{m.brand_system_size({ size })}</Button>
          {/each}
          <Button disabled data-variant="disabled">{m.brand_system_disabled()}</Button>
          <Button variant="outline" disabled>{m.brand_system_disabled_outline()}</Button>
        </div>
      </section>

      <!-- Forms -->
      <section class={section} data-component="forms">
        <h2 class={sectionTitle}>{m.brand_system_section_forms()}</h2>
        <div class="grid gap-6 sm:grid-cols-2">
          <div class="flex flex-col gap-2">
            <Label for="sys-name">{m.brand_system_company_name()}</Label>
            <Input id="sys-name" placeholder={m.brand_system_company_placeholder()} />
            <Label for="sys-disabled">{m.brand_system_disabled()}</Label>
            <Input id="sys-disabled" value={m.brand_system_read_only()} disabled />
          </div>
          <div class="flex flex-col gap-2">
            <Label for="sys-note">{m.brand_system_note()}</Label>
            <Textarea id="sys-note" placeholder={m.brand_system_note_placeholder()} rows={3} />
          </div>
          <div class="flex flex-col gap-2">
            <Label>{m.brand_system_plan()}</Label>
            <Select.Root type="single" value="team">
              <Select.Trigger class="w-full">{m.brand_system_sample_team()}</Select.Trigger>
              <Select.Content>
                <Select.Item value="solo">{m.brand_system_plan_solo()}</Select.Item>
                <Select.Item value="team">{m.brand_system_sample_team()}</Select.Item>
                <Select.Item value="company">{m.brand_sample_company()}</Select.Item>
              </Select.Content>
            </Select.Root>
          </div>
          <div class="flex flex-col justify-end gap-3">
            <div class="flex items-center gap-2">
              <Checkbox id="sys-check" checked />
              <Label for="sys-check">{m.brand_system_weekly_summary()}</Label>
            </div>
            <div class="flex items-center gap-2">
              <Checkbox id="sys-check-off" />
              <Label for="sys-check-off">{m.brand_system_share_guests()}</Label>
            </div>
            <div class="flex items-center gap-2">
              <Switch id="sys-switch" checked />
              <Label for="sys-switch">{m.brand_system_notifications()}</Label>
            </div>
          </div>
        </div>
      </section>

      <!-- Surfaces -->
      <section class={section} data-component="surfaces">
        <h2 class={sectionTitle}>{m.brand_system_section_surfaces()}</h2>
        <div class="grid gap-6 sm:grid-cols-2">
          <Card.Root>
            <Card.Header>
              <Card.Title>{m.brand_system_card_title()}</Card.Title>
              <Card.Description>{m.brand_system_card_body()}</Card.Description>
            </Card.Header>
            <Card.Content class="flex flex-wrap gap-2">
              <Badge>{m.brand_editor_font_primary()}</Badge>
              <Badge variant="secondary">{m.brand_editor_font_secondary()}</Badge>
              <Badge variant="outline">{m.brand_system_variant_outline()}</Badge>
              <Badge variant="destructive">{m.brand_system_variant_destructive()}</Badge>
            </Card.Content>
            <Card.Footer class="gap-2">
              <Button size="sm">{m.brand_system_open()}</Button>
              <Button size="sm" variant="ghost">{m.brand_system_later()}</Button>
            </Card.Footer>
          </Card.Root>
          <div class="flex flex-col gap-3">
            <Alert.Root>
              <Alert.Title>{m.brand_system_alert_title()}</Alert.Title>
              <Alert.Description>{m.brand_system_alert_body()}</Alert.Description>
            </Alert.Root>
            <Alert.Root variant="destructive">
              <Alert.Title>{m.brand_system_error_title()}</Alert.Title>
              <Alert.Description
                >{m.brand_system_error_body()}</Alert.Description
              >
            </Alert.Root>
          </div>
        </div>
      </section>

      <!-- Tabs + dialog -->
      <section class={section} data-component="tabs-dialog">
        <h2 class={sectionTitle}>{m.brand_system_section_tabs_dialog()}</h2>
        <div class="grid gap-6 sm:grid-cols-2">
          <Tabs.Root value="overview">
            <Tabs.List>
              <Tabs.Trigger value="overview">{m.brand_system_sample_overview()}</Tabs.Trigger>
              <Tabs.Trigger value="activity">{m.brand_system_tab_activity()}</Tabs.Trigger>
              <Tabs.Trigger value="settings">{m.brand_system_tab_settings()}</Tabs.Trigger>
            </Tabs.List>
            <Tabs.Content value="overview" class="pt-3 text-sm text-muted-foreground">
              {m.brand_system_tab_overview_body()}
            </Tabs.Content>
            <Tabs.Content value="activity" class="pt-3 text-sm text-muted-foreground">
              {m.brand_system_tab_activity_body()}
            </Tabs.Content>
            <Tabs.Content value="settings" class="pt-3 text-sm text-muted-foreground">
              {m.brand_system_tab_settings_body()}
            </Tabs.Content>
          </Tabs.Root>
          <!-- Static open preview: the dialog's own surface + parts, in flow (no portal/overlay). -->
          <Dialog.Root open>
            <div
              class={cn(dialogSurfaceClass, 'max-w-none')}
              role="presentation"
              data-testid="system-dialog"
            >
              <Dialog.Header>
                <Dialog.Title>{m.brand_system_dialog_title()}</Dialog.Title>
                <Dialog.Description>{m.brand_system_dialog_body()}</Dialog.Description>
              </Dialog.Header>
              <Input dictation={false} placeholder={m.brand_system_email_placeholder()} aria-label={m.brand_system_email()} />
              <Dialog.Footer>
                <Button variant="outline">{m.brand_guide_cancel()}</Button>
                <Button>{m.brand_system_send_invite()}</Button>
              </Dialog.Footer>
            </div>
          </Dialog.Root>
        </div>
      </section>

      <!-- Table -->
      <section class={section} data-component="table">
        <h2 class={sectionTitle}>{m.brand_system_section_table()}</h2>
        <Table.Root>
          <Table.Header>
            <Table.Row>
              <Table.Head>{m.brand_system_table_project()}</Table.Head>
              <Table.Head>{m.brand_system_table_owner()}</Table.Head>
              <Table.Head class="text-right">{m.brand_social_status()}</Table.Head>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {#each rows as row (row.owner)}
              <Table.Row>
                <Table.Cell class="font-medium">{row.name()}</Table.Cell>
                <Table.Cell>{row.owner}</Table.Cell>
                <Table.Cell class="text-right">
                  <Badge variant={row.live ? 'default' : 'outline'}
                    >{row.live ? m.brand_system_status_live() : m.brand_editor_draft()}</Badge
                  >
                </Table.Cell>
              </Table.Row>
            {/each}
          </Table.Body>
        </Table.Root>
      </section>

      <!-- Colour roles -->
      <section class={section} data-component="colors">
        <h2 class={sectionTitle}>{m.brand_system_section_colors()}</h2>
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {#each COLOR_ROLES as { role, on } (role)}
            <div class="flex flex-col gap-1.5" data-role={role}>
              <div
                class="flex h-16 items-end rounded-md border border-border p-2 text-xs"
                style:background={`var(--${role})`}
                style:color={on ? `var(--${on})` : undefined}
              >
                {on ? 'Aa' : ''}
              </div>
              <span class="font-mono text-xs">--{role}</span>
            </div>
          {/each}
        </div>
      </section>

      <!-- Radius + shadow -->
      <section class={section} data-component="shape">
        <h2 class={sectionTitle}>{m.brand_system_section_shape()}</h2>
        <div class="flex flex-wrap gap-6">
          {#each RADIUS_SAMPLES as r (r)}
            <div class="flex flex-col items-center gap-1.5" data-radius={r}>
              <div class={cn('size-16 border border-border bg-muted', radiusClass[r])}></div>
              <span class="font-mono text-xs">{radiusToken(r)}</span>
            </div>
          {/each}
          {#each SHADOW_SAMPLES as s (s)}
            <div class="flex flex-col items-center gap-1.5" data-shadow={s}>
              <div class="size-16 rounded-md bg-card" style:box-shadow={`var(${s}, none)`}></div>
              <span class="font-mono text-xs">{s.slice(2)}</span>
            </div>
          {/each}
        </div>
      </section>
    </div>
  {/if}
</div>
