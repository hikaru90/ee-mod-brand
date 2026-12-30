<script lang="ts">
  import { Button, checkUpdated, Dialog, ErrorNotice, Input, invalidateAll, Label, loadChunk, Text, type ShownError } from 'eigen-sdk/official/ui'
  import { newId } from '../../../design/new-id'
  import type { FilmApi } from '../../../film/film-api'
  import type { FilmFileKind } from '../../../film/types'
  import { m } from '../../../ui/m'
  import { brandShownError } from '../brand-errors'

  /**
   * A clip, a picture or a piece of music for the film library. A clip is made ready here, in the person's own
   * browser, whatever their phone recorded it in; the original stays where it is.
   */
  let { api, names, onclose }: { api: FilmApi; names: string[]; onclose: () => void } = $props()
  let file = $state.raw<File | null>(null)
  let name = $state('')
  let source = $state('')
  let part = $state<number | null>(null)
  let busy = $state(false)
  let error = $state.raw<ShownError | null>(null)

  const KINDS: [string, FilmFileKind][] = [['video/', 'clip'], ['image/', 'picture'], ['audio/', 'music']]
  const kind = $derived(file ? (KINDS.find(([type]) => file!.type.startsWith(type))?.[1] ?? null) : null)
  const taken = $derived(names.includes(name))

  function pick(e: Event & { currentTarget: HTMLInputElement }) {
    file = e.currentTarget.files?.[0] ?? null
    error = file && !kind ? { error: m.brand_video_file_kinds(), agent: null } : null
    if (file) name = newId(file.name.replace(/\.[^.]+$/, ''), [], kind ?? 'file')
  }

  async function submit(e: SubmitEvent) {
    e.preventDefault()
    if (!file || !kind) return
    busy = true
    error = null
    try {
      let bytes: Blob | null = file
      let sound: Uint8Array | null = null
      if (kind === 'clip') {
        const { readyClip } = await loadChunk(() => import('../../../film/import'), checkUpdated)
        part = 0
        const ready = await readyClip(file, (done) => (part = done))
        bytes = new Blob([ready.bytes as Uint8Array<ArrayBuffer>], { type: 'video/mp4' })
        sound = ready.sound
      }
      await api.addFile({ kind, name, source: source.trim(), bytes, sound })
      await invalidateAll()
      onclose()
    } catch (err) {
      const trouble = err instanceof Error && 'trouble' in err ? err.trouble : null
      error = trouble ? { error: trouble === 'no_sound' ? m.brand_video_clip_no_sound() : m.brand_video_clip_unreadable(), agent: null } : brandShownError(err)
    } finally {
      busy = false
      part = null
    }
  }
</script>

<Dialog.Root open onOpenChange={(open) => !open && !busy && onclose()}>
  <Dialog.Content>
    <form class="flex min-w-0 flex-col gap-4" onsubmit={submit} data-testid="film-file-new">
      <Dialog.Header>
        <Dialog.Title>{m.brand_video_file_add()}</Dialog.Title>
        <Dialog.Description>{m.brand_video_file_hint()}</Dialog.Description>
      </Dialog.Header>
      <div class="flex flex-col gap-1.5">
        <Label for="film-file">{m.brand_video_file()}</Label>
        <Input id="film-file" type="file" accept="video/*,image/png,image/jpeg,image/webp,audio/*" disabled={busy} onchange={pick} />
      </div>
      <div class="flex flex-col gap-1.5">
        <Label for="film-file-name">{m.brand_video_file_name()}</Label>
        <Input id="film-file-name" value={name} onchange={(e) => (name = e.currentTarget.value = e.currentTarget.value.trim() ? newId(e.currentTarget.value, [], 'file') : '')} required maxlength={40} dictation={false} />
        <Text as="p" size="small" tone="muted">{taken ? m.brand_video_file_replaces() : m.brand_video_file_name_hint()}</Text>
      </div>
      <div class="flex flex-col gap-1.5">
        <Label for="film-file-source">{m.brand_video_source()}</Label>
        <Input id="film-file-source" bind:value={source} required maxlength={300} placeholder={m.brand_video_source_example()} />
      </div>
      {#if error}<ErrorNotice error={error.error} agent={error.agent} attempted="Adding a file to the film library (Brand › Video)" />{/if}
      <Dialog.Footer>
        <Button variant="ghost" disabled={busy} onclick={onclose}>{m.brand_persona_cancel()}</Button>
        <Button type="submit" disabled={busy || !kind || name === '' || source.trim() === ''}>
          {part !== null && part < 1 ? m.brand_video_file_ready({ percent: Math.round(part * 100) }) : busy ? m.brand_social_uploading() : taken ? m.brand_video_file_replace() : m.brand_video_file_add()}
        </Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
