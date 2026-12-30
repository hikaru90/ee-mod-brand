<script lang="ts">
  import { Button, docTitle, Empty, resolve } from 'eigen-sdk/official/ui'
  import type { PageProps } from 'eigen-sdk/official/ui/types'
  import { filmApi } from '../../../film/film-api'
  import { m } from '../../../ui/m'
  import type { load } from './+page.server'
  import FilmEditor from './film-editor.svelte'
  import FilmLibrary from './film-library.svelte'

  /** Brand › Video: films as documents, cut from the design system, the company's clips and its sounds. */
  let { data }: { data: PageProps<typeof load>['data'] } = $props()
  const api = filmApi('Working on a film (Brand › Video)')
  const open = $derived(data.films.find((f) => f.id === data.selected) ?? null)
</script>

<svelte:head>
  <title>{docTitle(open?.film.name ?? m.brand_tab_video(), m.nav_company_brand())}</title>
</svelte:head>

<div class="mt-8 flex w-full min-w-0 flex-col">
  {#if !data.design}
    <Empty.Root class="bg-card">
      <Empty.Header>
        <Empty.Title>{m.brand_video_no_style()}</Empty.Title>
        <Empty.Description>{m.brand_video_no_style_hint()}</Empty.Description>
      </Empty.Header>
      <Empty.Content><Button href={resolve('/brand/style' as '/brand')}>{m.brand_video_to_style()}</Button></Empty.Content>
    </Empty.Root>
  {:else if open}
    {#key open.id}
      <FilmEditor stored={open} view={data.design} files={data.files} kit={data.kit} render={data.renders.find((r) => r.filmId === open.id) ?? null} versions={data.versions.map((v) => v.version)} {api} />
    {/key}
  {:else}
    <FilmLibrary films={data.films} files={data.files} kit={data.kit} view={data.design} canEdit={data.canEdit} {api} />
  {/if}
</div>
