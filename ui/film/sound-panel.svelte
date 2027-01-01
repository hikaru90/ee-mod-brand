<script lang="ts">
  import { Button, Heading, Input, Label, NativeSelect, Text, Textarea } from 'eigen-sdk/official/ui'
  import Plus from '@lucide/svelte/icons/plus'
  import X from '@lucide/svelte/icons/x'
  import type { FilmOp } from '../../film/edit'
  import { FIRST_BED } from '../../film/starter'
  import { bedSchema, musicSchema, SCENE_MAX, type Film, type FilmFile, type Music } from '../../film/types'
  import type { SocialFormatId } from '../../social/types'
  import { SOCIAL_FORMATS } from '../../social/types'
  import { formatLabel } from '../design/labels'
  import { m } from '../m'
  import NumberField from './number-field.svelte'

  /** What holds for the whole film: its name and shape, its look, its tempo, and the music under it. */
  let { film, files, onedit }: { film: Film; files: FilmFile[]; onedit: (...ops: FilmOp[]) => void } = $props()

  const songs = $derived(files.filter((f) => f.hasSound))
  const first = (file: string): Music => musicSchema.parse({ file })
  function choose(value: string, index: number | null) {
    const gone: FilmOp[] = index === null ? [] : [{ do: 'remove_music', music: index }]
    if (value === 'none') onedit(...gone, { do: 'set_bed', bed: null })
    else if (value === 'bed') onedit(...gone, { do: 'set_bed', bed: bedSchema.parse(FIRST_BED) })
    else if (index === null) onedit({ do: 'set_bed', bed: null }, { do: 'add_music', music: first(value) })
    else onedit({ do: 'set_music', music: index, to: { ...film.music[index]!, file: value, from: 0 } })
  }
  const change = (index: number, to: Partial<Music>) => onedit({ do: 'set_music', music: index, to: { ...film.music[index]!, ...to } })
</script>

{#snippet choice(value: string, index: number | null)}
  <div class="flex min-w-0 flex-col gap-1.5">
    <Label for="film-music-{index ?? 'one'}">{m.brand_video_music()}</Label>
    <NativeSelect containerClass="w-full" id="film-music-{index ?? 'one'}" {value} onchange={(e) => choose(e.currentTarget.value, index)}>
      {#if film.music.length < 2}
        <option value="none">{m.brand_video_music_none()}</option>
        <option value="bed">{m.brand_video_music_bed()}</option>
      {/if}
      {#each songs as f (f.id)}<option value={f.name}>{f.name}</option>{/each}
      {#if index !== null && !songs.some((f) => f.name === value)}<option {value}>{value}</option>{/if}
    </NativeSelect>
  </div>
{/snippet}

<section class="@container flex min-w-0 flex-col gap-4 rounded-lg bg-card p-4" data-testid="film-whole">
  <Heading level={3}>{m.brand_video_whole()}</Heading>
  <div class="grid gap-3 @md:grid-cols-2 @3xl:grid-cols-[2fr_repeat(4,minmax(0,1fr))]">
    <div class="flex min-w-0 flex-col gap-1.5">
      <Label for="film-name">{m.brand_video_name()}</Label>
      <Input id="film-name" value={film.name} maxlength={120} onchange={(e) => (e.currentTarget.value.trim() ? onedit({ do: 'film', name: e.currentTarget.value.trim() }) : (e.currentTarget.value = film.name))} />
    </div>
    <div class="flex min-w-0 flex-col gap-1.5">
      <Label for="film-format">{m.brand_design_format()}</Label>
      <NativeSelect containerClass="w-full" id="film-format" value={film.format} onchange={(e) => onedit({ do: 'film', format: e.currentTarget.value as SocialFormatId })}>
        {#each SOCIAL_FORMATS as f (f.id)}<option value={f.id}>{formatLabel(f.id)} {f.ratio}</option>{/each}
      </NativeSelect>
    </div>
    <NumberField id="film-bpm" label={m.brand_video_tempo()} value={film.bpm} min={40} max={200} step={1} onchange={(bpm) => onedit({ do: 'film', bpm })} />
    {#if film.music.length === 0}{@render choice(film.bed ? 'bed' : 'none', null)}{/if}
    {#if film.music.length === 0 && film.bed}
      <NumberField id="film-bed-db" label={m.brand_video_music_loud()} value={film.bed.db} min={-60} max={0} step={1} onchange={(db) => onedit({ do: 'set_bed', bed: { ...film.bed!, db } })} />
    {/if}
  </div>
  <div class="flex min-w-0 flex-col gap-1.5">
    <Label for="film-look">{m.brand_video_look()}</Label>
    <Textarea id="film-look" rows={2} maxlength={SCENE_MAX} placeholder={m.brand_video_look_example()} value={film.look} oninput={(e) => onedit({ do: 'film', look: e.currentTarget.value })} />
    <Text as="p" size="small" tone="muted">{m.brand_video_look_hint()}</Text>
  </div>
  {#each film.music as music, i (i)}
    <div class="grid items-end gap-3 @md:grid-cols-2 @3xl:grid-cols-4">
      {@render choice(music.file, i)}
      <NumberField id="film-music-at-{i}" label={m.brand_video_music_at()} value={music.at + 1} min={1} max={400} onchange={(at) => change(i, { at: at - 1 })} />
      <NumberField id="film-music-from-{i}" label={m.brand_video_from()} value={music.from} min={0} max={600} step={0.1} onchange={(from) => change(i, { from })} />
      <div class="flex min-w-0 items-end gap-2">
        <div class="min-w-0 flex-1"><NumberField id="film-music-db-{i}" label={m.brand_video_music_loud()} value={music.db} min={-60} max={12} step={1} onchange={(db) => change(i, { db })} /></div>
        {#if film.music.length > 1}<Button variant="ghost" size="icon" aria-label={m.brand_video_music_remove()} onclick={() => onedit({ do: 'remove_music', music: i })}><X /></Button>{/if}
      </div>
    </div>
  {/each}
  {#if film.music.length > 0 && film.music.length < 12}
    <Button variant="ghost" class="self-start" onclick={() => onedit({ do: 'add_music', music: first(songs[0]!.name) })} disabled={songs.length === 0}><Plus />{m.brand_video_music_more()}</Button>
  {/if}
</section>
