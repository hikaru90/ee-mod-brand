<script lang="ts">
  import { cn, Text, uiLocale } from 'eigen-sdk/official/ui'
  import type { DesignView } from '../../design/view'
  import type { Heard } from '../../film/player'
  import type { Cue } from '../../film/timeline'
  import { beatSeconds, placeCuts } from '../../film/timeline'
  import type { Film, FilmFile, SoundKit } from '../../film/types'
  import { socialFormat } from '../../social/types'
  import Piece from '../design/piece.svelte'
  import { m } from '../m'
  import { amount, cutName, filmPage } from './names'

  /** The film along its beats: cuts, every sound, music and voices, with the playhead over all of them. */
  let {
    film,
    view,
    files,
    kit,
    heard,
    at,
    cut: selected,
    cue: marked,
    onseek,
    onpick,
    onlength,
    oncue,
  }: {
    film: Film
    view: DesignView
    files: FilmFile[]
    kit: SoundKit
    heard: Heard | null
    /** Seconds. */
    at: number
    cut: string
    /** The sound placed by hand that is open. */
    cue: number | null
    onseek: (seconds: number) => void
    onpick: (cut: string) => void
    onlength: (cut: string, beats: number) => void
    oncue: (cue: Cue) => void
  } = $props()

  const placed = $derived(placeCuts(film))
  const total = $derived(placed.at(-1)!.end)
  const beat = $derived(beatSeconds(film))
  const beats = $derived(total / beat)
  const share = (seconds: number) => `${(Math.min(seconds, total) / total) * 100}%`
  const size = $derived(socialFormat(film.format))
  /** A number on the ruler every bar, fewer in a long film. */
  const every = $derived(beats > 80 ? 16 : beats > 40 ? 8 : 4)
  const marks = $derived(Array.from({ length: Math.ceil(beats / every) }, (_, i) => i * every))
  const voices = $derived(heard?.peaks.voice.some((p) => p > 0.003) ?? false)

  const tracks = $derived<('music' | 'voice')[]>(voices ? ['music', 'voice'] : ['music'])

  /** The end of a cut someone is pulling, before they let go. */
  let pulling = $state<{ cut: string; beats: number } | null>(null)
  let lanes = $state<HTMLElement | null>(null)

  const secondsAt = (e: PointerEvent | MouseEvent) => {
    const box = lanes!.getBoundingClientRect()
    return Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)) * total
  }
  function scrub(e: PointerEvent & { currentTarget: HTMLElement }) {
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId)
    if (e.buttons & 1) onseek(secondsAt(e))
  }
  function keys(e: KeyboardEvent) {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (e.key === 'Home') onseek(0)
    else if (e.key === 'End') onseek(total)
    else if (step) onseek((Math.round(at / beat / 0.5) * 0.5 + step * 0.5) * beat)
    else return
    e.preventDefault()
  }
  function pull(e: PointerEvent & { currentTarget: HTMLElement }, id: string) {
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    pulling = { cut: id, beats: film.cuts.find((c) => c.id === id)!.beats }
  }
  function pulled(e: PointerEvent, start: number) {
    if (!pulling) return
    pulling = { ...pulling, beats: Math.max(0.5, Math.round(((secondsAt(e) - start) / beat) * 2) / 2) }
  }
  function letGo() {
    if (pulling && pulling.beats !== film.cuts.find((c) => c.id === pulling!.cut)!.beats) onlength(pulling.cut, pulling.beats)
    pulling = null
  }
  const soundName = (id: string) => kit.sounds.find((s) => s.id === id)?.name ?? id
  const wave = (peaks: number[]) => {
    const top = Math.max(0.02, ...peaks)
    return peaks.map((p, i) => (p < 0.0005 ? '' : `M${i + 0.5} ${16 - Math.max(0.5, (p / top) * 14)}V${16 + Math.max(0.5, (p / top) * 14)}`)).join('')
  }
</script>

{#snippet name(words: string)}<div class="flex h-full items-center"><Text size="small" tone="muted">{words}</Text></div>{/snippet}

<!-- A long film scrolls in its own box; its lanes never get too narrow to hit. -->
<div class="overflow-x-auto" data-testid="film-timeline">
  <div class="grid grid-cols-[4rem_minmax(0,1fr)] gap-x-2" style:min-width="{Math.max(18, beats * 1.1)}rem">
    <div class="flex flex-col gap-2">
      <div class="h-6">{@render name(m.brand_video_beat())}</div>
      <div class="h-14">{@render name(m.brand_video_cuts())}</div>
      <div class="h-8">{@render name(m.brand_video_sounds())}</div>
      <div class="h-8">{@render name(m.brand_video_music())}</div>
      {#if voices}<div class="h-8">{@render name(m.brand_video_voices())}</div>{/if}
    </div>
    <div class="relative flex min-w-0 flex-col gap-2" bind:this={lanes}>
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div
        class="relative h-6 cursor-ew-resize touch-none rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        role="slider"
        tabindex="0"
        aria-label={m.brand_video_playhead()}
        aria-valuemin={0}
        aria-valuemax={Math.round(total * 10) / 10}
        aria-valuenow={Math.round(at * 10) / 10}
        aria-valuetext={m.brand_video_time({ at: amount(Math.round(at * 10) / 10, uiLocale()), total: amount(total, uiLocale()) })}
        onpointerdown={scrub}
        onpointermove={scrub}
        onkeydown={keys}
      >
        {#each marks as mark (mark)}<span class="absolute inset-y-0 flex items-center pl-1" style:left={share(mark * beat)}><Text size="mono" tone="muted">{mark + 1}</Text></span>{/each}
      </div>
      <div class="relative h-14">
        {#each placed as p (p.id)}
          {@const cut = film.cuts[p.index]!}
          {@const long = pulling?.cut === p.id ? pulling.beats * beat : p.end - p.start}
          <div class="absolute inset-y-0 pr-1 {pulling?.cut === p.id ? 'z-10' : ''}" style:left={share(p.start)} style:width="{(long / total) * 100}%">
            <button
              type="button"
              class={cn('flex size-full items-center gap-2 overflow-hidden rounded-lg text-left', p.id === selected ? 'bg-foreground text-background' : 'bg-muted')}
              style:padding="4px"
              aria-pressed={p.id === selected}
              aria-label={m.brand_video_cut_label({ name: cutName(cut, view.design), beats: amount(cut.beats, uiLocale()) })}
              onclick={() => onpick(p.id)}
            >
              <span class="block h-full shrink-0 overflow-hidden rounded-[4px] bg-card" style:aspect-ratio="{size.width} / {size.height}">
                <Piece html={filmPage(film, view, files, p.id)} width={size.width} height={size.height} title={cutName(cut, view.design)} />
              </span>
              <span class="flex min-w-0 flex-col">
                <span class="type-small truncate font-medium">{cutName(cut, view.design)}</span>
                <span class="type-small truncate opacity-70">{amount(pulling?.cut === p.id ? pulling.beats : cut.beats, uiLocale())}</span>
              </span>
            </button>
            <!-- The length also has a field in the cut's panel, for the keyboard. -->
            <div
              class="absolute inset-y-0 right-0 w-3 cursor-col-resize touch-none"
              aria-hidden="true"
              data-testid="film-cut-end"
              onpointerdown={(e) => pull(e, p.id)}
              onpointermove={(e) => pulled(e, p.start)}
              onpointerup={letGo}
              onpointercancel={() => (pulling = null)}
            ></div>
          </div>
        {/each}
      </div>
      <div class="relative h-8 rounded-lg bg-muted/50">
        {#each heard?.report.cues ?? [] as cue, i (i)}
          {@const hand = cue.of && 'cue' in cue.of ? cue.of.cue : null}
          <button
            type="button"
            class={cn(
              'absolute top-1/2 h-4 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full after:absolute after:-inset-1',
              cue.buried ? 'bg-muted-foreground/40' : 'bg-foreground',
              hand !== null && 'h-6',
              hand !== null && hand === marked && 'ring-2 ring-ring ring-offset-1',
            )}
            style:left={share(cue.at)}
            title={m.brand_video_cue_label({ name: soundName(cue.sound), at: amount(cue.at / beat + 1, uiLocale()) })}
            aria-label={m.brand_video_cue_label({ name: soundName(cue.sound), at: amount(cue.at / beat + 1, uiLocale()) })}
            onclick={() => oncue(cue)}
          ></button>
        {/each}
      </div>
      {#each tracks as track (track)}
        <svg class="h-8 w-full text-muted-foreground" viewBox="0 0 240 32" preserveAspectRatio="none" aria-hidden="true">
          {#if heard?.peaks[track].some((p) => p > 0.0005)}<path d={wave(heard.peaks[track])} stroke="currentColor" stroke-width="0.6" />{/if}
        </svg>
      {/each}
      <div class="pointer-events-none absolute inset-y-0 z-20 w-0.5 -translate-x-1/2 rounded-full bg-[var(--tone-coral)]" style:left={share(at)} aria-hidden="true"></div>
    </div>
  </div>
</div>
