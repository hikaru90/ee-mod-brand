<script lang="ts">
  import { AlertDialog, Button, Empty, ErrorNotice, Heading, invalidateAll, Item, resolve, Text, uiLocale, type ShownError } from 'eigen-sdk/official/ui'
  import Music from '@lucide/svelte/icons/music'
  import Plus from '@lucide/svelte/icons/plus'
  import Trash from '@lucide/svelte/icons/trash-2'
  import type { DesignView } from '../../../design/view'
  import { fileUrl, type FilmApi } from '../../../film/film-api'
  import { filmSeconds } from '../../../film/timeline'
  import type { Film, FilmFile, SoundKit, StoredFilm } from '../../../film/types'
  import { socialFormat } from '../../../social/types'
  import { formatLabel } from '../../../ui/design/labels'
  import Piece from '../../../ui/design/piece.svelte'
  import { amount, filmPage, kindName } from '../../../ui/film/names'
  import { m } from '../../../ui/m'
  import { brandShownError } from '../brand-errors'
  import FilmFileDialog from './film-file-dialog.svelte'
  import FilmNewDialog from './film-new-dialog.svelte'
  import SoundKitPanel from './sound-kit-panel.svelte'

  /** All films, the clips, pictures and music they are cut from, and the sounds every film uses. */
  let { films, files, kit, view, canEdit, api }: { films: StoredFilm[]; files: FilmFile[]; kit: SoundKit; view: DesignView; canEdit: boolean; api: FilmApi } = $props()

  let starting = $state(false)
  let adding = $state(false)
  let removing = $state.raw<FilmFile | null>(null)
  let error = $state.raw<ShownError | null>(null)

  /** The cut that stands for the film: the first one with a picture. */
  const face = (film: Film) => (film.cuts.find((c) => !('note' in c.slide)) ?? film.cuts[0]!).id
  const about = (f: FilmFile) => [kindName(f.kind), ...(f.seconds === null ? [] : [m.brand_video_seconds({ seconds: amount(Math.round(f.seconds * 10) / 10, uiLocale()) })]), f.source].join(' · ')

  async function remove() {
    const file = removing!
    removing = null
    error = null
    try {
      await api.removeFile(file.id)
      await invalidateAll()
    } catch (err) {
      error = brandShownError(err)
    }
  }
</script>

<div class="@container flex min-w-0 flex-col gap-8">
  <section class="flex min-w-0 flex-col gap-4">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex min-w-0 flex-col gap-1">
        <Heading level={2}>{m.brand_video_heading()}</Heading>
        <Text as="p" tone="muted">{m.brand_video_intro()}</Text>
      </div>
      <Button onclick={() => (starting = true)}><Plus />{m.brand_video_new()}</Button>
    </header>
    {#if films.length === 0}
      <Empty.Root class="bg-card" data-testid="films-empty">
        <Empty.Header>
          <Empty.Title>{m.brand_video_empty()}</Empty.Title>
          <Empty.Description>{m.brand_video_empty_hint()}</Empty.Description>
        </Empty.Header>
      </Empty.Root>
    {:else}
      <ul class="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,13rem),1fr))]" data-testid="films">
        {#each films as f (f.id)}
          {@const size = socialFormat(f.film.format)}
          <li class="flex min-w-0">
            <a href={`${resolve('/brand/video' as '/brand')}?film=${f.id}`} class="flex w-full min-w-0 flex-col gap-3 rounded-lg bg-card p-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring">
              <span class="flex h-56 items-center justify-center overflow-hidden rounded-md bg-muted p-3">
                <span class="block overflow-hidden rounded-[4px] {size.width > size.height ? 'w-full' : 'h-full'}" style:aspect-ratio="{size.width} / {size.height}">
                  <Piece html={filmPage(f.film, view, files, face(f.film))} width={size.width} height={size.height} title={f.film.name} />
                </span>
              </span>
              <span class="flex min-w-0 flex-col">
                <span class="type-label truncate">{f.film.name}</span>
                <Text size="small" tone="muted">{m.brand_video_card({ format: formatLabel(f.film.format), seconds: amount(Math.round(filmSeconds(f.film) * 10) / 10, uiLocale()) })}</Text>
              </span>
            </a>
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  {#if error}<ErrorNotice error={error.error} agent={error.agent} attempted="Changing the film library (Brand › Video)" />{/if}

  <section class="flex min-w-0 flex-col gap-4">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex min-w-0 flex-col gap-1">
        <Heading level={2}>{m.brand_video_library()}</Heading>
        <Text as="p" tone="muted">{m.brand_video_library_hint()}</Text>
      </div>
      <Button variant="outline" onclick={() => (adding = true)}><Plus />{m.brand_video_file_add()}</Button>
    </header>
    {#if files.length === 0}
      <Text as="p" size="small" tone="muted">{m.brand_video_library_empty()}</Text>
    {:else}
      <Item.Group class="grid gap-2 @3xl:grid-cols-2" data-testid="film-files">
        {#each files as f (f.id)}
          <Item.Root variant="outline" class="flex-nowrap bg-card">
            <Item.Media variant="image">
              {#if f.kind === 'clip'}<video src="{fileUrl(f)}#t=0.1" muted playsinline preload="metadata" class="size-full object-cover" aria-hidden="true"></video>
              {:else if f.kind === 'picture'}<img src={fileUrl(f)} alt="" loading="lazy" />
              {:else}<span class="flex size-full items-center justify-center bg-muted"><Music class="size-4" /></span>{/if}
            </Item.Media>
            <Item.Content class="min-w-0">
              <Item.Title><span class="truncate">{f.name}</span></Item.Title>
              <Item.Description><span class="block truncate" title={f.source}>{about(f)}</span></Item.Description>
            </Item.Content>
            <Item.Actions>
              <Button variant="ghost" size="icon" aria-label={m.brand_video_file_remove({ name: f.name })} title={m.brand_video_file_remove({ name: f.name })} onclick={() => (removing = f)}><Trash /></Button>
            </Item.Actions>
          </Item.Root>
        {/each}
      </Item.Group>
    {/if}
  </section>

  <SoundKitPanel {kit} {canEdit} {api} />
</div>

{#if starting}<FilmNewDialog {api} onclose={() => (starting = false)} />{/if}
{#if adding}<FilmFileDialog {api} names={files.map((f) => f.name)} onclose={() => (adding = false)} />{/if}
<AlertDialog.Root open={removing !== null} onOpenChange={(open: boolean) => !open && (removing = null)}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>{m.brand_video_file_remove({ name: removing?.name ?? '' })}</AlertDialog.Title>
      <AlertDialog.Description>{m.brand_video_file_remove_hint()}</AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel>{m.brand_persona_cancel()}</AlertDialog.Cancel>
      <AlertDialog.Action onclick={remove}>{m.brand_video_file_remove_go()}</AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
