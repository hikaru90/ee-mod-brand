<script lang="ts">
  import { Button, checkUpdated, CopyButton, Dialog, ErrorNotice, Label, loadChunk, Text, Textarea, type ShownError } from 'eigen-sdk/official/ui'
  import Download from '@lucide/svelte/icons/download'
  import type { Design } from '../../../design/types'
  import { briefOf } from '../../../film/brief'
  import type { FilmApi } from '../../../film/film-api'
  import type { Film } from '../../../film/types'
  import { m } from '../../../ui/m'
  import { brandShownError } from '../brand-errors'

  /** What a video model needs to make the finished film: the text, and a download with the rough film, its pictures and its sound. Nothing is sent anywhere. */
  let { filmId, film, design, api, ready, onclose }: { filmId: string; film: Film; design: Design; api: FilmApi; /** Stores what is still on the desk; false when that failed. */ ready: () => Promise<boolean>; onclose: () => void } = $props()

  const brief = $derived(briefOf(film, design))
  const missing = $derived(brief.missing.map((what) => (what === 'scene' ? m.brand_video_handover_no_scene() : m.brand_video_handover_no_look())))
  let busy = $state(false)
  let part = $state<number | null>(null)
  let vp9 = $state(false)
  let error = $state.raw<ShownError | null>(null)

  async function download() {
    busy = true
    vp9 = false
    error = null
    try {
      // What could not be stored is said on the page behind this.
      if (!(await ready())) return onclose()
      const made = await api.package(filmId)
      let bytes = made.bytes
      if (!made.h264) {
        const { packageAsH264 } = await loadChunk(() => import('../../../film/import'), checkUpdated)
        try {
          bytes = await packageAsH264(bytes, (done) => (part = done))
        } catch (err) {
          console.error('[brand] this browser could not turn the rough film into H.264', err)
          vp9 = true
        }
      }
      const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/zip' }))
      const link = Object.assign(document.createElement('a'), { href: url, download: made.name })
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (err) {
      error = brandShownError(err)
    } finally {
      busy = false
      part = null
    }
  }
</script>

<Dialog.Root open onOpenChange={(open) => !open && !busy && onclose()}>
  <Dialog.Content data-testid="film-handover">
    <Dialog.Header>
      <Dialog.Title>{m.brand_video_handover()}</Dialog.Title>
      <Dialog.Description>{m.brand_video_handover_hint()}</Dialog.Description>
    </Dialog.Header>
    {#if missing.length}
      <ul class="flex flex-col gap-1 rounded-md bg-muted p-3" data-testid="film-handover-missing">
        {#each missing as line (line)}<li><Text as="p" size="small">{line}</Text></li>{/each}
      </ul>
    {/if}
    <div class="flex min-w-0 flex-col gap-1.5">
      <div class="flex items-center justify-between gap-2">
        <Label for="film-brief">{m.brand_video_handover_text()}</Label>
        <CopyButton value={brief.prompt} label={m.brand_video_handover_copy()} testid="film-brief-copy" />
      </div>
      <Textarea id="film-brief" rows={10} readonly dictation={false} value={brief.prompt} />
    </div>
    <Text as="p" size="small" tone="muted">{m.brand_video_handover_back()}</Text>
    {#if vp9}<Text as="p" size="small" role="status">{m.brand_video_handover_vp9()}</Text>{/if}
    {#if error}<ErrorNotice error={error.error} agent={error.agent} attempted="Downloading a film for a video model (Brand › Video)" />{/if}
    <Dialog.Footer>
      <Button variant="ghost" disabled={busy} onclick={onclose}>{m.brand_video_handover_close()}</Button>
      <Button disabled={busy} onclick={download}>
        <Download />{part !== null ? m.brand_video_file_ready({ percent: Math.round(part * 100) }) : busy ? m.brand_video_handover_making() : m.brand_video_handover_download()}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
