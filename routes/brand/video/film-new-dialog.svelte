<script lang="ts">
  import { Button, Dialog, ErrorNotice, goto, Input, Label, PillTabs, resolve, type ShownError } from 'eigen-sdk/official/ui'
  import type { FilmApi } from '../../../film/film-api'
  import type { SocialFormatId } from '../../../social/types'
  import { formatTabs } from '../../../ui/design/labels'
  import { m } from '../../../ui/m'
  import { brandShownError } from '../brand-errors'

  /** A new film: three cuts to fill, or another film as its template (same timing, movement and sound). */
  let { api, from = null, onclose }: { api: FilmApi; from?: { id: string; name: string } | null; onclose: () => void } = $props()
  let name = $state('')
  let format = $state<SocialFormatId>('portrait')
  let busy = $state(false)
  let error = $state.raw<ShownError | null>(null)

  async function submit(e: SubmitEvent) {
    e.preventDefault()
    busy = true
    error = null
    try {
      const made = await api.create(from ? { name: name.trim(), from: from.id } : { name: name.trim(), format })
      await goto(`${resolve('/brand/video' as '/brand')}?film=${made.filmId}`)
      onclose()
    } catch (err) {
      error = brandShownError(err)
    } finally {
      busy = false
    }
  }
</script>

<Dialog.Root open onOpenChange={(open) => !open && !busy && onclose()}>
  <Dialog.Content>
    <form class="flex min-w-0 flex-col gap-4" onsubmit={submit} data-testid="film-new">
      <Dialog.Header>
        <Dialog.Title>{from ? m.brand_video_template() : m.brand_video_new()}</Dialog.Title>
        <Dialog.Description>{from ? m.brand_video_template_hint({ name: from.name }) : m.brand_video_new_hint()}</Dialog.Description>
      </Dialog.Header>
      <div class="flex flex-col gap-1.5">
        <Label for="film-new-name">{m.brand_video_name()}</Label>
        <Input id="film-new-name" bind:value={name} required maxlength={120} />
      </div>
      {#if !from}<PillTabs role="group" label={m.brand_design_format()} tabs={formatTabs()} current={format} onselect={(id) => (format = id)} />{/if}
      {#if error}<ErrorNotice error={error.error} agent={error.agent} attempted="Starting a film (Brand › Video)" />{/if}
      <Dialog.Footer>
        <Button variant="ghost" disabled={busy} onclick={onclose}>{m.brand_persona_cancel()}</Button>
        <Button type="submit" disabled={busy || name.trim() === ''}>{m.brand_video_new_go()}</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
