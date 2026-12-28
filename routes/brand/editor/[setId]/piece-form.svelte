<script lang="ts">
  import { Button, Input, Label, PillTabs, Switch, Text, Textarea, uiLocale } from 'eigen-sdk/official/ui'
  import type { DesignLayout, DesignPart } from '../../../../design/types'
  import { drawn, layoutCanvas, layoutEmail, partPreview, type DesignView } from '../../../../design/view'
  import Frame from '../../../../ui/design/frame.svelte'
  import Piece from '../../../../ui/design/piece.svelte'
  import { m } from '../../../../ui/m'
  import Field from './field.svelte'

  /** A part or a layout: its HTML, the texts it takes, and how it looks while you change it. */
  let { kind, item = $bindable(), view, isNew }: { kind: 'parts' | 'layouts'; item: DesignPart | DesignLayout; view: DesignView; isNew: boolean } = $props()

  /** The design system with this item as it stands here. */
  const trial = $derived.by<DesignView>(() => {
    const put = <T extends { id: string }>(list: T[], one: T) => (list.some((x) => x.id === one.id) ? list.map((x) => (x.id === one.id ? one : x)) : [...list, one])
    const now = $state.snapshot(item) as typeof item
    return { ...view, design: kind === 'parts' ? { ...view.design, parts: put(view.design.parts, now) } : { ...view.design, layouts: put(view.design.layouts, now) } }
  })
  const picture = $derived(
    item.html.trim() === ''
      ? { html: null, problem: m.brand_design_piece_empty() }
      : drawn(() => (kind === 'parts' ? partPreview(trial, item as DesignPart) : item.channel === 'email' ? layoutEmail(trial, item) : layoutCanvas(trial, item, 'portrait')), uiLocale()),
  )
  const part = $derived(kind === 'parts' ? (item as DesignPart) : null)
</script>

<div class="overflow-hidden rounded-xl border border-border bg-card">
  {#if !picture.html}
    <div class="flex min-h-36 items-center justify-center p-4 text-center"><Text as="p" size="small" tone="muted">{picture.problem}</Text></div>
  {:else if item.channel === 'email'}
    <Frame html={picture.html} title={item.name} fit />
  {:else if kind === 'parts'}
    <Frame html={picture.html} title={item.name} class="h-36" />
  {:else}
    <div class="mx-auto w-full max-w-64"><Piece html={picture.html} width={1080} height={1350} title={item.name} /></div>
  {/if}
</div>
{#if isNew}
  <PillTabs
    role="group"
    label={m.brand_design_channel()}
    tabs={[
      { id: 'canvas' as const, label: m.brand_design_channel_canvas() },
      { id: 'email' as const, label: m.brand_design_channel_email() },
    ]}
    current={item.channel}
    onselect={(id) => (item.channel = id)}
  />
{/if}
<Field id="ds-name" label={m.brand_design_field_name()}>
  <Input id="ds-name" bind:value={item.name} required maxlength={80} />
</Field>
<Field id="ds-use" label={m.brand_design_field_use()}>
  <Input id="ds-use" bind:value={item.use} maxlength={300} />
</Field>
{#if part}
  <div class="flex items-center justify-between gap-3">
    <Label for="ds-required">{m.brand_design_part_required()}</Label>
    <Switch id="ds-required" checked={part.required ?? false} onCheckedChange={(on) => ((item as DesignPart).required = on || undefined)} />
  </div>
  <div class="flex items-center justify-between gap-3">
    <Label for="ds-own">{m.brand_design_part_own_colors()}</Label>
    <Switch id="ds-own" checked={part.ownColors ?? false} onCheckedChange={(on) => ((item as DesignPart).ownColors = on || undefined)} />
  </div>
{/if}
<Field id="ds-html" label={m.brand_design_html()} hint={m.brand_design_html_hint({ slot: '{{headline}}', part: '{{> logo}}' })}>
  <Textarea id="ds-html" dictation={false} class="font-mono" rows={8} spellcheck={false} bind:value={item.html} required />
</Field>
<div class="flex flex-col gap-2">
  <span class="text-sm font-medium" id="ds-slots">{m.brand_design_slots()}</span>
  <Text as="p" size="small" tone="muted">{m.brand_design_slots_hint()}</Text>
  <ul class="flex flex-col gap-3" aria-labelledby="ds-slots">
    {#each item.slots as slot, i (i)}
      <li class="flex flex-col gap-2 rounded-lg bg-muted p-3">
        <div class="flex items-center gap-2">
          <Input dictation={false} class="min-w-0 flex-1 font-mono" bind:value={slot.id} required aria-label={m.brand_design_slot_id()} placeholder={m.brand_design_slot_id()} />
          <Input class="min-w-0 flex-1" bind:value={slot.label} required aria-label={m.brand_design_field_name()} placeholder={m.brand_design_field_name()} />
          <Button type="button" variant="ghost" size="xs" onclick={() => (item.slots = item.slots.filter((_, n) => n !== i))}>{m.brand_design_remove()}</Button>
        </div>
        <Input bind:value={slot.sample} maxlength={600} aria-label={m.brand_design_slot_sample()} placeholder={m.brand_design_slot_sample()} />
      </li>
    {/each}
  </ul>
  <Button type="button" variant="outline" class="self-start" onclick={() => (item.slots = [...item.slots, { id: '', label: '', sample: '' }])}>{m.brand_design_slot_add()}</Button>
</div>
