<script lang="ts">
  import { Button, DropdownMenu, Heading, Label, NativeSelect, Switch, Text, Textarea, uiLocale } from 'eigen-sdk/official/ui'
  import ArrowLeft from '@lucide/svelte/icons/arrow-left'
  import ArrowRight from '@lucide/svelte/icons/arrow-right'
  import Copy from '@lucide/svelte/icons/copy'
  import Ellipsis from '@lucide/svelte/icons/ellipsis'
  import Trash from '@lucide/svelte/icons/trash-2'
  import { samplesOf } from '../../design/expand'
  import type { DesignView } from '../../design/view'
  import type { FilmOp } from '../../film/edit'
  import { freshId } from '../../film/edit'
  import { movesFor } from '../../film/starter'
  import { beatSeconds } from '../../film/timeline'
  import { NOTE_MAX, SCENE_MAX, type Cut, type Film, type FilmFile, type KitSound, type Picture, type SoundKit } from '../../film/types'
  import { m } from '../m'
  import Moves from './moves.svelte'
  import NumberField from './number-field.svelte'
  import { amount, cutName, kindName } from './names'

  /** One cut: how long, what it shows, its words, what moves in it and how that sounds. */
  let {
    film,
    cut,
    view,
    files,
    kit,
    onedit,
    onhear,
    onpick,
  }: {
    film: Film
    cut: Cut
    view: DesignView
    files: FilmFile[]
    kit: SoundKit
    onedit: (...ops: FilmOp[]) => void
    onhear: (sound: KitSound) => void
    onpick: (cut: string) => void
  } = $props()

  const layouts = $derived(view.design.layouts.filter((l) => l.channel === 'canvas'))
  const pictures = $derived(files.filter((f) => f.kind !== 'music'))
  const index = $derived(film.cuts.indexOf(cut))
  const slide = $derived(cut.slide)
  const file = $derived('file' in slide ? (files.find((f) => f.name === slide.file) ?? null) : null)
  /** The layout whose words can be written here: the picture itself, or what lies on a clip. */
  const worded = $derived('layout' in slide ? slide : 'file' in slide && slide.over && 'layout' in slide.over ? slide.over : null)
  const layout = $derived(worded ? (layouts.find((l) => l.id === worded.layout) ?? null) : null)
  const shows = $derived('note' in slide ? 'note' : 'file' in slide ? `file:${slide.file}` : 'html' in slide ? 'html' : `layout:${slide.layout}`)

  const show = (picture: Picture) => onedit({ do: 'set_cut', cut: cut.id, picture })
  /** Words someone wrote come along to another layout; the old one's example words don't. */
  function words(id: string) {
    const next = samplesOf(layouts.find((l) => l.id === id)!)
    const samples = layout ? samplesOf(layout) : {}
    const written = worded ? Object.entries(worded.slots).filter(([slot, text]) => text !== samples[slot]) : []
    return { layout: id, slots: { ...next, ...Object.fromEntries(written.filter(([slot]) => slot in next)) } }
  }
  function pick(value: string) {
    if (value === 'note') return show({ note: cut.scene.trim().slice(0, NOTE_MAX) || m.brand_video_note_first() })
    if (value.startsWith('file:')) {
      const chosen = pictures.find((f) => f.name === value.slice(5))!
      // The finished clip of a sketch takes the picture's place; the words and their movement stay on top of it.
      const on = 'layout' in slide && cut.scene.trim() ? { over: slide } : 'file' in slide && slide.over ? { over: slide.over } : {}
      return show({ file: chosen.name, from: 0, db: chosen.hasSound ? 0 : null, fit: 'cover', drift: 'none', ...on })
    }
    const id = value.slice(7)
    // What someone wrote on a card is the cut's scene; the card's own first line is not.
    const told = 'note' in slide && !cut.scene.trim() && slide.note !== m.brand_video_note_first() ? slide.note : ''
    // Moves belong to the parts of one layout: another one brings its own.
    onedit(
      { do: 'set_cut', cut: cut.id, picture: words(id), ...(told ? { scene: told } : {}) },
      ...cut.moves.map((): FilmOp => ({ do: 'remove_move', cut: cut.id, move: 0 })),
      ...movesFor(view.design, id).map((move): FilmOp => ({ do: 'add_move', cut: cut.id, move })),
    )
  }
  const clip = (change: Partial<Extract<Picture, { file: string }>>) => 'file' in slide && show({ ...slide, ...change })
  function over(id: string) {
    if (!('file' in slide)) return
    if (id === '') {
      const { over: _over, ...rest } = slide
      return show(rest)
    }
    clip({ over: words(id) })
  }
  function twice() {
    const id = freshId(film, cut.id)
    onedit({ do: 'add_cut', cut: { ...cut, id }, after: cut.id })
    onpick(id)
  }
  function remove() {
    const next = film.cuts[index + 1] ?? film.cuts[index - 1]!
    onedit({ do: 'remove_cut', cut: cut.id })
    onpick(next.id)
  }
  const move = (to: number) => onedit({ do: 'move_cut', cut: cut.id, after: to < index ? (film.cuts[index - 2]?.id ?? null) : film.cuts[index + 1]!.id })
</script>

<div class="flex min-w-0 flex-col gap-4" data-testid="film-cut">
  <div class="flex items-center justify-between gap-2">
    <div class="flex min-w-0 flex-col">
      <Heading level={3}>{cutName(cut, view.design)}</Heading>
      <Text as="p" size="small" tone="muted">{m.brand_video_cut_of({ number: index + 1, count: film.cuts.length, seconds: amount(cut.beats * beatSeconds(film), uiLocale()) })}</Text>
    </div>
    <div class="flex shrink-0 items-center gap-1">
      <Button variant="ghost" size="icon" disabled={index === 0} aria-label={m.brand_video_cut_earlier()} title={m.brand_video_cut_earlier()} onclick={() => move(index - 1)}><ArrowLeft /></Button>
      <Button variant="ghost" size="icon" disabled={index === film.cuts.length - 1} aria-label={m.brand_video_cut_later()} title={m.brand_video_cut_later()} onclick={() => move(index + 1)}><ArrowRight /></Button>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger>
          {#snippet child({ props })}<Button {...props} variant="ghost" size="icon" aria-label={m.brand_video_cut_more()}><Ellipsis /></Button>{/snippet}
        </DropdownMenu.Trigger>
        <DropdownMenu.Content align="end">
          <DropdownMenu.Item onclick={twice}><Copy />{m.brand_video_cut_twice()}</DropdownMenu.Item>
          <DropdownMenu.Item variant="destructive" disabled={film.cuts.length === 1} onclick={remove}><Trash />{m.brand_video_cut_remove()}</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Root>
    </div>
  </div>

  <div class="grid gap-3 @md:grid-cols-[minmax(0,1fr)_7rem]">
    <div class="flex min-w-0 flex-col gap-1.5">
      <Label for="film-shows">{m.brand_video_shows()}</Label>
      <NativeSelect containerClass="w-full" id="film-shows" value={shows} onchange={(e) => pick(e.currentTarget.value)}>
        <option value="note">{m.brand_video_open_card()}</option>
        {#if shows === 'html'}<option value="html">{m.brand_video_free()}</option>{/if}
        <optgroup label={m.brand_video_layouts()}>
          {#each layouts as l (l.id)}<option value="layout:{l.id}">{l.name}</option>{/each}
        </optgroup>
        {#if pictures.length || shows.startsWith('file:')}
          <optgroup label={m.brand_video_library()}>
            {#each pictures as f (f.id)}<option value="file:{f.name}">{f.name} · {kindName(f.kind)}</option>{/each}
            {#if 'file' in slide && !file}<option value={shows}>{slide.file}</option>{/if}
          </optgroup>
        {/if}
      </NativeSelect>
    </div>
    <NumberField id="film-beats" label={m.brand_video_length()} value={cut.beats} min={0.5} max={128} step={0.5} onchange={(beats) => onedit({ do: 'set_cut', cut: cut.id, beats })} />
  </div>

  {#if 'note' in slide}
    <div class="flex flex-col gap-1.5">
      <Label for="film-note">{m.brand_video_note()}</Label>
      <Textarea id="film-note" rows={2} maxlength={NOTE_MAX} value={slide.note} oninput={(e) => e.currentTarget.value.trim() && show({ note: e.currentTarget.value })} />
      <Text as="p" size="small" tone="muted">{m.brand_video_note_hint()}</Text>
    </div>
  {:else if 'html' in slide}
    <Text as="p" tone="muted">{m.brand_video_free_hint()}</Text>
  {:else if 'file' in slide}
    <div class="grid gap-3 @md:grid-cols-3">
      {#if file?.kind === 'clip'}
        <NumberField id="film-from" label={m.brand_video_from()} value={slide.from} min={0} max={Math.max(0, (file.seconds ?? 0) - 0.1)} step={0.1} onchange={(from) => clip({ from })} />
      {/if}
      <div class="flex min-w-0 flex-col gap-1.5">
        <Label for="film-drift">{m.brand_video_drift()}</Label>
        <NativeSelect containerClass="w-full" id="film-drift" value={slide.drift} onchange={(e) => clip({ drift: e.currentTarget.value as 'none' })}>
          <option value="none">{m.brand_video_drift_none()}</option>
          <option value="in">{m.brand_video_drift_in()}</option>
          <option value="out">{m.brand_video_drift_out()}</option>
        </NativeSelect>
      </div>
      <div class="flex min-w-0 flex-col gap-1.5">
        <Label for="film-over">{m.brand_video_over()}</Label>
        <NativeSelect containerClass="w-full" id="film-over" value={worded?.layout ?? (slide.over ? 'html' : '')} onchange={(e) => over(e.currentTarget.value)}>
          <option value="">{m.brand_video_nothing()}</option>
          {#if slide.over && 'html' in slide.over}<option value="html" disabled>{m.brand_video_free()}</option>{/if}
          {#each layouts as l (l.id)}<option value={l.id}>{l.name}</option>{/each}
        </NativeSelect>
      </div>
    </div>
    {#if file?.hasSound}
      <div class="flex items-center justify-between gap-3">
        <Label for="film-voice">{m.brand_video_voice()}</Label>
        <Switch id="film-voice" checked={slide.db !== null} onCheckedChange={(on: boolean) => clip({ db: on ? 0 : null })} />
      </div>
    {/if}
  {/if}

  {#if !('note' in slide)}
    <div class="flex flex-col gap-1.5">
      <Label for="film-scene">{m.brand_video_scene()}</Label>
      <Textarea id="film-scene" rows={2} maxlength={SCENE_MAX} placeholder={m.brand_video_scene_example()} value={cut.scene} oninput={(e) => onedit({ do: 'set_cut', cut: cut.id, scene: e.currentTarget.value })} />
      <Text as="p" size="small" tone="muted">{m.brand_video_scene_hint()}</Text>
    </div>
  {/if}

  {#if layout && worded}
    {#each layout.slots as slot (`${cut.id}-${layout.id}-${slot.id}`)}
      <div class="flex flex-col gap-1.5">
        <Label for="film-slot-{slot.id}">{slot.label}</Label>
        <Textarea id="film-slot-{slot.id}" rows={2} maxlength={600} value={worded.slots[slot.id] ?? ''} oninput={(e) => onedit({ do: 'set_words', cut: cut.id, words: { [slot.id]: e.currentTarget.value } })} />
      </div>
    {/each}
  {/if}

  {#if !('note' in slide)}
    {#key cut.id}<Moves {cut} design={view.design} {kit} {onedit} {onhear} />{/key}
  {/if}
</div>
