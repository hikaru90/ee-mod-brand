<script lang="ts">
  import { Input, NativeSelect } from 'eigen-sdk/official/ui'
  import { DESIGN_FONTS, type DesignType } from '../../../../design/types'
  import { fontNameOf, wordsFor, type DesignView } from '../../../../design/view'
  import TypeSample from '../../../../ui/design/type-sample.svelte'
  import { m } from '../../../../ui/m'
  import Field from './field.svelte'

  /** A text size: its typeface and how large it is on a post and in an email. */
  let { item = $bindable(), view }: { item: DesignType; view: DesignView } = $props()
  const words = $derived(wordsFor(view.design, Math.max(view.design.type.findIndex((t) => t.id === item.id), 0)))
  const FONT = { display: m.brand_style_font_headlines, sans: m.brand_style_font_text, mono: m.brand_editor_font_mono } as const
</script>

<div class="overflow-hidden rounded-xl border border-border bg-card p-4"><TypeSample type={item} cssVars={view.cssVars} {words} /></div>
<Field id="ds-name" label={m.brand_design_field_name()}>
  <Input id="ds-name" bind:value={item.name} required maxlength={80} />
</Field>
<Field id="ds-use" label={m.brand_design_field_use()}>
  <Input id="ds-use" bind:value={item.use} maxlength={300} />
</Field>
<Field id="ds-font" label={m.brand_design_type_font()} hint={m.brand_design_type_font_hint()}>
  <NativeSelect id="ds-font" bind:value={item.font}>
    {#each DESIGN_FONTS as font (font)}<option value={font}>{FONT[font]()}: {fontNameOf(view, font)}</option>{/each}
  </NativeSelect>
</Field>
<div class="grid gap-4 sm:grid-cols-2">
  <Field id="ds-canvas" label={m.brand_design_type_canvas()}><Input id="ds-canvas" type="number" min="8" max="400" step="any" required bind:value={item.canvas} /></Field>
  <Field id="ds-email" label={m.brand_design_type_email()}><Input id="ds-email" type="number" min="8" max="100" step="any" required bind:value={item.email} /></Field>
  <Field id="ds-weight" label={m.brand_design_type_weight()}><Input id="ds-weight" type="number" min="100" max="900" step="1" required bind:value={item.weight} /></Field>
  <Field id="ds-line" label={m.brand_design_type_line_height()}><Input id="ds-line" type="number" min="0.8" max="2.5" step="any" required bind:value={item.lineHeight} /></Field>
  <Field id="ds-tracking" label={m.brand_design_type_tracking()}><Input id="ds-tracking" type="number" min="-0.2" max="0.5" step="any" required bind:value={item.tracking} /></Field>
</div>
