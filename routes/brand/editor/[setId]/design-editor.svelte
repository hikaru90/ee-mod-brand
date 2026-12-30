<script lang="ts">
  import { Badge, Button, Card, ErrorNotice, Heading, Input, invalidateAll, Item, Text, Textarea, uiLocale, type ShownError } from 'eigen-sdk/official/ui'
  import { designApi, type DesignApi, type DesignChange } from '../../../../design/design-api'
  import type { Design, DesignAsset } from '../../../../design/types'
  import { colorLabel, drawn, fontNameOf, layoutCanvas, layoutEmail, partPreview, partsToShow, type DesignView } from '../../../../design/view'
  import Frame from '../../../../ui/design/frame.svelte'
  import Piece from '../../../../ui/design/piece.svelte'
  import Swatch from '../../../../ui/design/swatch.svelte'
  import { m } from '../../../../ui/m'
  import { brandShownError } from '../../brand-errors'
  import Field from './field.svelte'
  import FileDialog from './file-dialog.svelte'
  import ItemDialog, { type Editing } from './item-dialog.svelte'

  /**
   * A draft's design system, thing by thing: colours, text sizes, parts, layouts, rules and files. Every save is
   * brand.design_save, which puts everything together once first, so nothing broken is ever kept.
   */
  let { view: loaded, files, api = designApi(m.brand_design_what()) }: { view: DesignView; files: DesignAsset[]; api?: DesignApi } = $props()

  // What was saved here last; the page's own load brings the files and typefaces.
  // svelte-ignore state_referenced_locally
  let design = $state.raw<Design>(loaded.design)
  const view = $derived<DesignView>({ ...loaded, design })
  let editing = $state.raw<Editing | null>(null)
  let addingFile = $state(false)
  let error = $state<ShownError | null>(null)
  let busy = $state(false)
  let saved = $state(false)

  // svelte-ignore state_referenced_locally
  let details = $state({
    minCanvasText: design.minCanvasText,
    motionSeconds: design.motionSeconds,
    background: design.email.background ?? '',
    cardRadius: design.email.cardRadius ?? 0,
    css: design.css,
  })

  async function save(change: DesignChange) {
    design = await api.save(loaded.setId, change)
    await invalidateAll()
  }

  async function act(run: () => Promise<void>) {
    busy = true
    error = null
    saved = false
    try {
      await run()
    } catch (err) {
      error = brandShownError(err)
    } finally {
      busy = false
    }
  }

  function saveDetails(e: SubmitEvent) {
    e.preventDefault()
    void act(async () => {
      const background = details.background.trim()
      await save({
        minCanvasText: details.minCanvasText,
        motionSeconds: details.motionSeconds,
        css: details.css,
        email: { ...(background ? { background } : {}), cardRadius: details.cardRadius },
      })
      saved = true
    })
  }

  const blank = {
    colors: () => ({ kind: 'colors', isNew: true, item: { id: '', name: '', use: '', value: '#888888' } }),
    type: () => ({ kind: 'type', isNew: true, item: { id: '', name: '', use: '', font: 'sans', canvas: 42, email: 16, lineHeight: 1.4, tracking: 0, weight: 400 } }),
    parts: () => ({ kind: 'parts', isNew: true, item: { id: '', name: '', use: '', channel: 'canvas', html: '', slots: [] } }),
    layouts: () => ({ kind: 'layouts', isNew: true, item: { id: '', name: '', use: '', channel: 'canvas', html: '', slots: [] } }),
    rules: () => ({ kind: 'rules', isNew: true, item: { id: '', kind: 'do', text: '', about: 'words' } }),
  } satisfies { [K in Editing['kind']]: () => Editing }

  const channelName = (channel: 'canvas' | 'email') => (channel === 'email' ? m.brand_design_channel_email() : m.brand_design_channel_canvas())
</script>

{#snippet head(title: string, add: string, onclick: () => void)}
  <div class="flex flex-wrap items-center justify-between gap-3">
    <Heading level={2}>{title}</Heading>
    <Button variant="outline" {onclick}>{add}</Button>
  </div>
{/snippet}

<div class="mx-auto flex w-full max-w-5xl flex-col gap-10 p-4 pb-10" data-testid="design-editor">
  {#if error}<ErrorNotice error={error.error} agent={error.agent} attempted="Changing the draft design system (Brand › Design system)" />{/if}

  <section class="flex flex-col gap-3">
    {@render head(m.brand_style_colors(), m.brand_design_color_add(), () => (editing = blank.colors()))}
    <Item.Group class="gap-2">
      {#each design.colors as color (color.id)}
        <Item.Root variant="outline">
          <Item.Media><Swatch value={color.value} cssVars={view.cssVars} /></Item.Media>
          <Item.Content class="min-w-0">
            <Item.Title>{color.name}<Text size="mono" tone="muted">{colorLabel(view, color.value)}</Text></Item.Title>
            {#if color.use}<Item.Description>{color.use}</Item.Description>{/if}
          </Item.Content>
          <Item.Actions><Button variant="outline" aria-label={m.brand_design_change_named({ name: color.name })} onclick={() => (editing = { kind: 'colors', item: color, isNew: false })}>{m.brand_design_change()}</Button></Item.Actions>
        </Item.Root>
      {/each}
    </Item.Group>
  </section>

  <section class="flex flex-col gap-3">
    {@render head(m.brand_design_type(), m.brand_design_type_add(), () => (editing = blank.type()))}
    <Item.Group class="gap-2">
      {#each design.type as type (type.id)}
        <Item.Root variant="outline">
          <Item.Content class="min-w-0">
            <Item.Title>{type.name}</Item.Title>
            <Item.Description>{m.brand_design_type_line({ name: '', font: fontNameOf(view, type.font), canvas: type.canvas, email: type.email }).trim()}</Item.Description>
          </Item.Content>
          <Item.Actions><Button variant="outline" aria-label={m.brand_design_change_named({ name: type.name })} onclick={() => (editing = { kind: 'type', item: type, isNew: false })}>{m.brand_design_change()}</Button></Item.Actions>
        </Item.Root>
      {/each}
    </Item.Group>
  </section>

  {#each [{ kind: 'parts' as const, title: m.brand_design_parts(), add: m.brand_design_part_add() }, { kind: 'layouts' as const, title: m.brand_design_layouts(), add: m.brand_design_layout_add() }] as group (group.kind)}
    <section class="flex flex-col gap-3">
      {@render head(group.title, group.add, () => (editing = blank[group.kind]()))}
      <ul class="grid gap-3 @xl:grid-cols-2 @3xl:grid-cols-3">
        {#each group.kind === 'parts' ? partsToShow(design.parts) : design.layouts as piece (`${piece.channel}-${piece.id}`)}
          {@const picture = drawn(() => (group.kind === 'parts' ? partPreview(view, piece) : piece.channel === 'email' ? layoutEmail(view, piece) : layoutCanvas(view, piece, 'portrait')), uiLocale())}
          <li class="flex flex-col overflow-hidden rounded-xl border border-border bg-card">
            <div class="h-40 overflow-hidden border-b border-border" style:background={view.cssVars['--background']}>
              {#if picture.html && group.kind === 'layouts' && piece.channel === 'canvas'}
                <div class="mx-auto w-32"><Piece html={picture.html} width={1080} height={1350} title={piece.name} /></div>
              {:else if picture.html}
                <Frame html={picture.html} title={piece.name} class="h-full" />
              {/if}
            </div>
            <div class="flex flex-1 flex-col gap-0.5 p-4">
              <span class="flex flex-wrap items-center gap-2"><Text class="font-medium">{piece.name}</Text><Badge variant="secondary">{channelName(piece.channel)}</Badge></span>
              <Text as="p" size="small" tone="muted" class="flex-1">{picture.problem ?? piece.use}</Text>
              <Button
                variant="outline"
                class="mt-3 self-start"
                aria-label={m.brand_design_change_named({ name: piece.name })}
                onclick={() => (editing = { kind: group.kind, item: piece, isNew: false } as Editing)}>{m.brand_design_change()}</Button
              >
            </div>
          </li>
        {/each}
      </ul>
    </section>
  {/each}

  <section class="flex flex-col gap-3">
    {@render head(m.brand_design_rules(), m.brand_design_rule_add(), () => (editing = blank.rules()))}
    <Item.Group class="gap-2">
      {#each design.rules as rule (rule.id)}
        <Item.Root variant="outline">
          <Item.Media><Badge variant="secondary" dot={rule.kind === 'do' ? 'on' : 'bad'}>{rule.kind === 'do' ? m.brand_design_always() : m.brand_design_never()}</Badge></Item.Media>
          <Item.Content class="min-w-0"><Text as="p">{rule.text}</Text></Item.Content>
          <Item.Actions><Button variant="outline" aria-label={m.brand_design_change_named({ name: rule.text })} onclick={() => (editing = { kind: 'rules', item: rule, isNew: false })}>{m.brand_design_change()}</Button></Item.Actions>
        </Item.Root>
      {/each}
    </Item.Group>
  </section>

  <section class="flex flex-col gap-3" data-testid="design-files">
    {@render head(m.brand_design_files(), m.brand_design_file_add(), () => (addingFile = true))}
    <Text as="p" tone="muted">{m.brand_design_files_intro()}</Text>
    {#if files.length > 0}
      <Item.Group class="gap-2">
        {#each files as file (file.id)}
          <Item.Root variant="outline">
            <Item.Media>
              {#if file.kind === 'font'}
                <span class="flex size-10 items-center justify-center" style:font-size="24px" style:font-family={`"${file.name}"`} style:font-weight={file.weight?.split(' ')[0]} style:font-style={file.style}>Aa</span>
              {:else}
                <img class="size-10 rounded object-contain" src={loaded.assets[file.name]} alt="" />
              {/if}
            </Item.Media>
            <Item.Content class="min-w-0">
              <Item.Title>{file.name}</Item.Title>
              <Item.Description>{file.kind === 'font' ? m.brand_design_file_font_line({ weight: file.weight ?? '400' }) : file.kind === 'logo' ? m.brand_design_file_logo() : m.brand_design_file_image()}</Item.Description>
            </Item.Content>
            <Item.Actions>
              <Button
                variant="outline"
                disabled={busy}
                aria-label={m.brand_design_remove_named({ name: file.name })}
                onclick={() =>
                  void act(async () => {
                    await api.removeAsset(file.id)
                    await invalidateAll()
                  })}>{m.brand_design_remove()}</Button
              >
            </Item.Actions>
          </Item.Root>
        {/each}
      </Item.Group>
    {/if}
  </section>

  <section class="flex flex-col gap-3">
    <Heading level={2}>{m.brand_design_details()}</Heading>
    <Card.Root>
      <Card.Content>
        <form class="flex flex-col gap-4" onsubmit={saveDetails}>
          <div class="grid gap-4 @lg:grid-cols-2">
            <Field id="ds-min" label={m.brand_design_min_text()} hint={m.brand_design_min_text_hint()}><Input id="ds-min" type="number" min="8" max="100" step="any" required bind:value={details.minCanvasText} /></Field>
            <Field id="ds-motion" label={m.brand_design_motion_seconds()} hint={m.brand_design_motion_seconds_hint()}><Input id="ds-motion" type="number" min="1" max="20" step="any" required bind:value={details.motionSeconds} /></Field>
            <Field id="ds-bg" label={m.brand_design_email_background()} hint={m.brand_design_email_background_hint()}><Input id="ds-bg" dictation={false} bind:value={details.background} /></Field>
            <Field id="ds-radius" label={m.brand_design_email_radius()} hint={m.brand_design_email_radius_hint()}><Input id="ds-radius" type="number" min="0" max="60" step="1" required bind:value={details.cardRadius} /></Field>
          </div>
          <Field id="ds-css" label={m.brand_design_css()} hint={m.brand_design_css_hint()}>
            <Textarea id="ds-css" dictation={false} class="font-mono" rows={8} spellcheck={false} bind:value={details.css} />
          </Field>
          <div class="flex items-center gap-3">
            <Button type="submit" disabled={busy}>{m.brand_social_save()}</Button>
            {#if saved}<Text size="small" tone="muted" role="status">{m.brand_design_saved()}</Text>{/if}
          </div>
        </form>
      </Card.Content>
    </Card.Root>
  </section>
</div>

{#if editing}
  <ItemDialog {editing} {view} {save} onClose={() => (editing = null)} />
{/if}
{#if addingFile}
  <FileDialog
    add={async (asset) => {
      await api.addAsset(asset)
      await invalidateAll()
    }}
    onClose={() => (addingFile = false)}
  />
{/if}
