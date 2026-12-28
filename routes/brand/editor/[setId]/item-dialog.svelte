<script lang="ts" module>
  import type { DesignColor, DesignLayout, DesignPart, DesignRule, DesignType } from '../../../../design/types'

  /** One thing of the design system being changed (or made new). */
  export type Editing =
    | { kind: 'colors'; item: DesignColor; isNew: boolean }
    | { kind: 'type'; item: DesignType; isNew: boolean }
    | { kind: 'parts'; item: DesignPart; isNew: boolean }
    | { kind: 'layouts'; item: DesignLayout; isNew: boolean }
    | { kind: 'rules'; item: DesignRule; isNew: boolean }
</script>

<script lang="ts">
  import { Button, Dialog, ErrorNotice, type ShownError } from 'eigen-sdk/official/ui'
  import type { DesignChange } from '../../../../design/design-api'
  import { newId } from '../../../../design/new-id'
  import type { DesignView } from '../../../../design/view'
  import { m } from '../../../../ui/m'
  import { brandShownError } from '../../brand-errors'
  import ColorForm from './color-form.svelte'
  import PieceForm from './piece-form.svelte'
  import RuleForm from './rule-form.svelte'
  import TypeForm from './type-form.svelte'

  let { editing, view, save, onClose }: { editing: Editing; view: DesignView; save: (change: DesignChange) => Promise<void>; onClose: () => void } = $props()

  // The dialog is opened anew for every item, so its copy is made once.
  // svelte-ignore state_referenced_locally
  let at = $state<Editing>(structuredClone($state.snapshot(editing)) as Editing)
  let busy = $state(false)
  let error = $state<ShownError | null>(null)

  const TITLE = {
    colors: { add: m.brand_design_color_add, edit: m.brand_design_color_edit },
    type: { add: m.brand_design_type_add, edit: m.brand_design_type_edit },
    parts: { add: m.brand_design_part_add, edit: m.brand_design_part_edit },
    layouts: { add: m.brand_design_layout_add, edit: m.brand_design_layout_edit },
    rules: { add: m.brand_design_rule_add, edit: m.brand_design_rule_edit },
  } as const

  async function send(change: DesignChange) {
    busy = true
    error = null
    try {
      await save(change)
      onClose()
    } catch (err) {
      error = brandShownError(err)
    } finally {
      busy = false
    }
  }

  function submit(e: SubmitEvent) {
    e.preventDefault()
    const item = $state.snapshot(at.item) as Editing['item']
    if (at.isNew) item.id = newId('text' in item ? item.text : item.name, view.design[at.kind].map((x) => x.id), at.kind)
    void send({ [at.kind]: [item] })
  }
</script>

<Dialog.Root open onOpenChange={(open) => !open && onClose()}>
  <Dialog.Content class={at.kind === 'parts' || at.kind === 'layouts' ? 'max-w-2xl' : undefined}>
    <form class="flex min-w-0 flex-col gap-4" onsubmit={submit}>
      <Dialog.Header>
        <Dialog.Title>{TITLE[at.kind][at.isNew ? 'add' : 'edit']()}</Dialog.Title>
      </Dialog.Header>
      {#if at.kind === 'colors'}<ColorForm bind:item={at.item} {view} />
      {:else if at.kind === 'type'}<TypeForm bind:item={at.item} {view} />
      {:else if at.kind === 'rules'}<RuleForm bind:item={at.item} />
      {:else}<PieceForm kind={at.kind} bind:item={at.item} {view} isNew={at.isNew} />{/if}
      {#if error}<ErrorNotice error={error.error} agent={error.agent} attempted="Changing the draft design system (Brand › Design system)" />{/if}
      <Dialog.Footer>
        {#if !at.isNew}
          <Button type="button" variant="ghost" class="sm:mr-auto" disabled={busy} onclick={() => void send({ remove: { [at.kind]: [at.item.id] } })}>{m.brand_design_remove()}</Button>
        {/if}
        <Button type="button" variant="ghost" onclick={onClose}>{m.brand_persona_cancel()}</Button>
        <Button type="submit" disabled={busy}>{m.brand_social_save()}</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
