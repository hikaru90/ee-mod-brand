<script lang="ts">
  import { Button, Dialog, ErrorNotice, Input, NativeSelect, PillTabs, type ShownError } from 'eigen-sdk/official/ui'
  import type { AssetAdd } from '../../../../design/assets'
  import { newId } from '../../../../design/new-id'
  import type { DesignAssetKind } from '../../../../design/types'
  import { m } from '../../../../ui/m'
  import { brandShownError } from '../../brand-errors'
  import Field from './field.svelte'

  /** A font, a logo or a picture for the parts. The same name takes the old file's place. */
  let { add, onClose }: { add: (asset: AssetAdd) => Promise<void>; onClose: () => void } = $props()

  let kind = $state<DesignAssetKind>('font')
  let file = $state<File | null>(null)
  let name = $state('')
  let weight = $state('400')
  let style = $state<'normal' | 'italic'>('normal')
  let busy = $state(false)
  let error = $state<ShownError | null>(null)

  const stem = (f: File) => f.name.replace(/\.[^.]+$/, '')
  function pick(e: Event & { currentTarget: HTMLInputElement }) {
    file = e.currentTarget.files?.[0] ?? null
    if (file && name.trim() === '') name = kind === 'font' ? stem(file) : newId(stem(file), [], kind)
  }
  function choose(next: DesignAssetKind) {
    kind = next
    file = null
    name = ''
  }

  const base64 = (f: File) =>
    new Promise<string>((done, fail) => {
      const reader = new FileReader()
      reader.onload = () => done(String(reader.result).split(',')[1] ?? '')
      reader.onerror = () => fail(reader.error)
      reader.readAsDataURL(f)
    })

  async function submit(e: SubmitEvent) {
    e.preventDefault()
    if (!file) return
    busy = true
    error = null
    try {
      const dataB64 = await base64(file)
      await add(kind === 'font' ? { kind, name: name.trim(), weight: weight.trim(), style, dataB64 } : { kind, name: name.trim(), dataB64 })
      onClose()
    } catch (err) {
      error = brandShownError(err)
    } finally {
      busy = false
    }
  }
</script>

<Dialog.Root open onOpenChange={(open) => !open && onClose()}>
  <Dialog.Content>
    <form class="flex min-w-0 flex-col gap-4" onsubmit={submit}>
      <Dialog.Header>
        <Dialog.Title>{m.brand_design_file_add()}</Dialog.Title>
        <Dialog.Description>{m.brand_design_file_limits()}</Dialog.Description>
      </Dialog.Header>
      <PillTabs
        role="group"
        label={m.brand_design_file_kind()}
        tabs={[
          { id: 'font' as const, label: m.brand_design_file_font() },
          { id: 'logo' as const, label: m.brand_design_file_logo() },
          { id: 'image' as const, label: m.brand_design_file_image() },
        ]}
        current={kind}
        onselect={choose}
      />
      {#key kind}
        <Field id="ds-file" label={m.brand_design_file()}>
          <input id="ds-file" type="file" required accept={kind === 'font' ? '.woff2,font/woff2' : 'image/png,image/jpeg,image/webp'} class="text-sm" onchange={pick} />
        </Field>
      {/key}
      <Field id="ds-file-name" label={m.brand_design_field_name()} hint={kind === 'font' ? m.brand_design_file_font_hint() : m.brand_design_file_image_hint({ use: `asset:${name.trim() || 'name'}` })}>
        <Input id="ds-file-name" dictation={false} bind:value={name} required maxlength={kind === 'font' ? 80 : 40} />
      </Field>
      {#if kind === 'font'}
        <div class="grid gap-4 sm:grid-cols-2">
          <Field id="ds-file-weight" label={m.brand_design_type_weight()} hint={m.brand_design_file_weight_hint()}>
            <Input id="ds-file-weight" dictation={false} bind:value={weight} required />
          </Field>
          <Field id="ds-file-style" label={m.brand_design_file_style()}>
            <NativeSelect id="ds-file-style" bind:value={style}>
              <option value="normal">{m.brand_design_file_upright()}</option>
              <option value="italic">{m.brand_design_file_italic()}</option>
            </NativeSelect>
          </Field>
        </div>
      {/if}
      {#if error}<ErrorNotice error={error.error} agent={error.agent} attempted="Adding a file to the design system (Brand › Design system)" />{/if}
      <Dialog.Footer>
        <Button type="button" variant="ghost" onclick={onClose}>{m.brand_persona_cancel()}</Button>
        <Button type="submit" disabled={busy || !file}>{m.brand_design_file_add()}</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
