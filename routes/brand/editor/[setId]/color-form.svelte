<script lang="ts">
  import { Button, Input } from 'eigen-sdk/official/ui'
  import type { DesignColor } from '../../../../design/types'
  import { colorCode, type DesignView } from '../../../../design/view'
  import Swatch from '../../../../ui/design/swatch.svelte'
  import { m } from '../../../../ui/m'
  import Field from './field.svelte'

  /** A colour: what it is for, how often it may show up, and which parts it belongs to. */
  let { item = $bindable(), view }: { item: DesignColor; view: DesignView } = $props()

  const code = $derived(colorCode(view, item.value))
  const parts = $derived(view.design.parts.filter((p) => p.channel === 'canvas'))
  function toggle(id: string) {
    const only = item.only ?? []
    const next = only.includes(id) ? only.filter((x) => x !== id) : [...only, id]
    item.only = next.length > 0 ? next : undefined
  }
</script>

<Field id="ds-name" label={m.brand_design_field_name()}>
  <Input id="ds-name" bind:value={item.name} required maxlength={80} />
</Field>
<Field id="ds-use" label={m.brand_design_field_use()} hint={m.brand_design_color_use_hint()}>
  <Input id="ds-use" bind:value={item.use} maxlength={300} />
</Field>
<Field id="ds-value" label={m.brand_design_color_value()} hint={m.brand_design_color_value_hint()}>
  <div class="flex items-center gap-2">
    {#if code}
      <input type="color" class="h-8 w-10 shrink-0 cursor-pointer" aria-label={m.brand_editor_pick_color({ name: item.name })} value={code} onchange={(e) => (item.value = e.currentTarget.value)} />
    {:else}
      <Swatch value={item.value} cssVars={view.cssVars} />
    {/if}
    <Input id="ds-value" dictation={false} class="flex-1" bind:value={item.value} required maxlength={300} />
  </div>
</Field>
<Field id="ds-max" label={m.brand_design_color_max()} hint={m.brand_design_color_max_hint()}>
  <Input id="ds-max" type="number" class="w-24" min="1" max="20" value={item.max ?? ''} oninput={(e) => (item.max = e.currentTarget.value === '' ? undefined : Number(e.currentTarget.value))} />
</Field>
{#if parts.length > 0}
  <div class="flex flex-col gap-1.5">
    <span class="text-sm font-medium" id="ds-only">{m.brand_design_color_only()}</span>
    <div class="flex flex-wrap items-center gap-2" role="group" aria-labelledby="ds-only">
      {#each parts as part (part.id)}
        {@const on = item.only?.includes(part.id) ?? false}
        <Button type="button" size="xs" variant={on ? 'secondary' : 'ghost'} aria-pressed={on} onclick={() => toggle(part.id)}>{part.name}</Button>
      {/each}
    </div>
  </div>
{/if}
