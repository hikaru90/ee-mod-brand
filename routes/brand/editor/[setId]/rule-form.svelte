<script lang="ts">
  import { NativeSelect, PillTabs, Textarea } from 'eigen-sdk/official/ui'
  import type { DesignChannel, DesignRule } from '../../../../design/types'
  import { m } from '../../../../ui/m'
  import Field from './field.svelte'

  /** Something the company always or never does; a rule about words is checked on every post. */
  let { item = $bindable() }: { item: DesignRule } = $props()
</script>

<PillTabs
  role="group"
  label={m.brand_design_rules()}
  tabs={[
    { id: 'do' as const, label: m.brand_design_always() },
    { id: 'dont' as const, label: m.brand_design_never() },
  ]}
  current={item.kind}
  onselect={(id) => (item.kind = id)}
/>
<Field id="ds-text" label={m.brand_design_rule_text()} hint={m.brand_design_rule_text_hint()}>
  <Textarea id="ds-text" rows={2} bind:value={item.text} required maxlength={300} />
</Field>
<Field id="ds-about" label={m.brand_design_rule_about()} hint={item.about === 'words' ? m.brand_design_rule_words_hint() : m.brand_design_rule_look_hint()}>
  <NativeSelect id="ds-about" bind:value={item.about}>
    <option value="words">{m.brand_design_rule_words()}</option>
    <option value="look">{m.brand_design_rule_look()}</option>
  </NativeSelect>
</Field>
<Field id="ds-channel" label={m.brand_design_rule_where()}>
  <NativeSelect id="ds-channel" value={item.channel ?? ''} onchange={(e) => (item.channel = e.currentTarget.value === '' ? undefined : (e.currentTarget.value as DesignChannel))}>
    <option value="">{m.brand_design_rule_everywhere()}</option>
    <option value="canvas">{m.brand_design_channel_canvas()}</option>
    <option value="email">{m.brand_design_channel_email()}</option>
  </NativeSelect>
</Field>
<Field id="ds-example" label={m.brand_design_rule_example()} hint={m.brand_design_rule_example_hint()}>
  <Textarea id="ds-example" dictation={false} class="font-mono" rows={4} spellcheck={false} value={item.example ?? ''} oninput={(e) => (item.example = e.currentTarget.value.trim() === '' ? undefined : e.currentTarget.value)} />
</Field>
