<script lang="ts">
  import { Badge, Button, DropdownMenu, ErrorNotice, goto, Heading, Label, NativeSelect, PillTabs, resolve, Text, uiLocale, type ShownError } from 'eigen-sdk/official/ui'
  import ArrowLeft from '@lucide/svelte/icons/arrow-left'
  import Copy from '@lucide/svelte/icons/copy'
  import Ellipsis from '@lucide/svelte/icons/ellipsis'
  import Pause from '@lucide/svelte/icons/pause'
  import Play from '@lucide/svelte/icons/play'
  import Plus from '@lucide/svelte/icons/plus'
  import Redo from '@lucide/svelte/icons/redo-2'
  import Scissors from '@lucide/svelte/icons/scissors'
  import Trash from '@lucide/svelte/icons/trash-2'
  import Undo from '@lucide/svelte/icons/undo-2'
  import { onDestroy, onMount, untrack } from 'svelte'
  import type { DesignView } from '../../../design/view'
  import { newest, onDesk, queued } from '../../../film/desk'
  import { editFilm, freshId, type FilmOp } from '../../../film/edit'
  import { fileUrl, type FilmApi } from '../../../film/film-api'
  import { FilmPlayer, LISTEN, type Heard, type Listen, type Shown } from '../../../film/player'
  import type { Stereo } from '../../../film/sound/dsp'
  import { readWav } from '../../../film/sound/wav'
  import { beatSeconds, filmSeconds, placeCuts, type Cue } from '../../../film/timeline'
  import { cueSchema, cutSchema, type Film, type FilmFile, type FilmRender, type SoundKit, type StoredFilm } from '../../../film/types'
  import { saidOf, say } from '../../../said'
  import CutPanel from '../../../ui/film/cut-panel.svelte'
  import { amount, filmPage } from '../../../ui/film/names'
  import NumberField from '../../../ui/film/number-field.svelte'
  import SoundPanel from '../../../ui/film/sound-panel.svelte'
  import Stage from '../../../ui/film/stage.svelte'
  import Timeline from '../../../ui/film/timeline.svelte'
  import { formatLabel } from '../../../ui/design/labels'
  import { m } from '../../../ui/m'
  import { brandRequestError, BrandRequestError, brandShownError } from '../brand-errors'
  import FilmFinishDialog from './film-finish-dialog.svelte'
  import FilmHandoverDialog from './film-handover-dialog.svelte'
  import FilmNewDialog from './film-new-dialog.svelte'

  /**
   * The cutting desk of one film. A step shows and sounds at once and is stored a moment later; what others do
   * to the film (an assistant, a colleague) arrives by itself. Everything here is a step of brand.film_edit.
   */
  let {
    stored,
    view,
    files,
    kit,
    render,
    versions,
    api,
  }: { stored: StoredFilm; view: DesignView; files: FilmFile[]; kit: SoundKit; render: FilmRender | null; versions: number[]; api: FilmApi } = $props()

  /** A moment to wait before storing: someone types, or tries a few values. */
  const STORE_AFTER_MS = 500

  let saved = $state.raw<StoredFilm | null>(null)
  let sent = $state.raw<{ on: number; ops: FilmOp[] } | null>(null)
  let waiting = $state.raw<FilmOp[]>([])
  const base = $derived(newest(stored, saved))
  const film = $derived(onDesk(base, sent, waiting))

  // The page opens one editor per film, so what someone can go back to starts from the film as it was opened.
  let back = $state.raw<number[]>(untrack(() => versions.filter((v) => v < stored.version).sort((a, b) => a - b)))
  let ahead = $state.raw<number[]>([])
  /** The version this page made or opened last: a newer one is somebody else's. */
  let mine = $state(untrack(() => stored.version))
  let error = $state.raw<ShownError | null>(null)
  let stepping = $state(false)

  let picked = $state(untrack(() => stored.film.cuts[0]!.id))
  const cut = $derived(film.cuts.find((c) => c.id === picked) ?? film.cuts[0]!)
  let cueOpen = $state<number | null>(null)
  const cue = $derived(cueOpen === null ? null : (film.cues[cueOpen] ?? null))
  let at = $state(0)
  let playing = $state(false)
  let listen = $state<Listen>('all')
  let heard = $state.raw<Heard | null>(null)
  let dialog = $state<'finish' | 'handover' | 'template' | null>(null)
  let started = $state.raw<FilmRender | null>(null)

  const shown = $derived<Shown>({ film, html: filmPage(film, view, files), kit })
  const total = $derived(filmSeconds(film))
  const beat = $derived(beatSeconds(film))
  const making = $derived(started && (!render || render.createdAt < started.createdAt) ? started : render)
  const busy = $derived(making?.status === 'waiting' || making?.status === 'drawing')
  const cards = $derived(film.cuts.filter((c) => 'note' in c.slide).length)
  const notes = $derived([
    ...(cards ? [m.brand_video_note_cards({ count: cards })] : []),
    ...(heard?.report.short ?? []).map((s) => m.brand_video_note_short({ name: s.file, seconds: amount(Math.round(s.missing * 10) / 10, uiLocale()) })),
    ...[...new Set((heard?.report.cues ?? []).filter((c) => c.buried && c.of && 'cue' in c.of).map((c) => m.brand_video_note_buried({ name: kit.sounds.find((s) => s.id === c.sound)?.name ?? c.sound, beat: amount(c.at / beat + 1, uiLocale()) })))],
  ])

  const shownOf = (err: unknown): ShownError => {
    const said = saidOf(err)
    return said ? { error: say(said, uiLocale()), agent: null } : brandShownError(err)
  }

  /** The library's sounds, read once per file. */
  const sounds = new Map<string, Promise<Stereo | null>>()
  async function readSound(url: string): Promise<Stereo | null> {
    const res = await fetch(url)
    if (!res.ok) throw brandRequestError(res.status, await res.text(), 'Reading a sound of the film library (Brand › Video)')
    return readWav(new Uint8Array(await res.arrayBuffer()))
  }
  const player = new FilmPlayer(
    (name) => {
      const file = files.find((f) => f.name === name)
      if (!file?.hasSound) return Promise.resolve(null)
      const url = fileUrl(file, 'sound')
      if (!sounds.has(url)) {
        const read = readSound(url)
        // A failed read is tried again the next time.
        read.catch(() => sounds.delete(url))
        sounds.set(url, read)
      }
      return sounds.get(url)!
    },
    {
      time: (seconds) => (at = seconds),
      playing: (on) => (playing = on),
      sound: (now) => (heard = now ?? heard),
      trouble: (err) => (error = shownOf(err)),
    },
  )

  let timer: ReturnType<typeof setTimeout> | undefined
  function edit(...ops: FilmOp[]) {
    error = null
    try {
      editFilm(film, ops)
    } catch (err) {
      error = saidOf(err) ? shownOf(err) : { error: m.brand_video_value_bad(), agent: null }
      return
    }
    waiting = ops.reduce(queued, waiting)
    clearTimeout(timer)
    timer = setTimeout(() => void store(), STORE_AFTER_MS)
  }
  function kept(next: { version: number; film: Film; updatedAt: string }) {
    saved = { ...base, version: next.version, film: next.film, updatedAt: next.updatedAt }
    mine = next.version
  }
  let storing: Promise<boolean> | null = null
  /** Stores what is waiting; false when something could not be stored (the error says what). */
  async function store(): Promise<boolean> {
    clearTimeout(timer)
    if (storing && !(await storing)) return false
    if (waiting.length === 0) return true
    storing = put(base.version, waiting)
    const done = await storing
    storing = null
    return done && (waiting.length === 0 || store())
  }
  async function put(on: number, ops: FilmOp[]): Promise<boolean> {
    sent = { on, ops }
    waiting = []
    try {
      kept(await api.edit(stored.id, on, ops))
      back = [...back, on]
      ahead = []
      return true
    } catch (err) {
      if (err instanceof BrandRequestError) return await again(err, on, ops)
      // The connection, not the step: it stays on the desk and the next change sends it again.
      waiting = [...ops, ...waiting]
      error = shownOf(err)
      return false
    } finally {
      sent = null
    }
  }
  /** Someone else was faster: the same steps on the film as it is now. */
  async function again(err: unknown, on: number, ops: FilmOp[]): Promise<boolean> {
    try {
      const now = await api.read(stored.id)
      if (now.version === on) throw err
      kept(await api.edit(stored.id, now.version, ops))
      back = [...back, now.version]
      ahead = []
      return true
    } catch (last) {
      error = shownOf(last)
      return false
    }
  }

  async function step(to: 'back' | 'ahead') {
    stepping = true
    try {
      if (!(await store())) return
      const now = base.version
      // What someone else changed since is the first thing to take back.
      const target = to === 'back' ? (now > mine ? mine : back.at(-1)) : ahead.at(-1)
      if (target === undefined) return
      if (to === 'back') {
        if (now === mine) back = back.slice(0, -1)
        ahead = [...ahead, now]
      } else {
        ahead = ahead.slice(0, -1)
        back = [...back, now]
      }
      kept(await api.restore(stored.id, target))
    } catch (err) {
      error = shownOf(err)
    } finally {
      stepping = false
    }
  }
  onDestroy(() => {
    if (waiting.length) void store()
  })

  const clock = (seconds: number) => new Intl.NumberFormat(uiLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(seconds)
  function toggle() {
    if (playing) return player.pause()
    if (begin !== null) seek(begin)
    void player.play().catch((err: unknown) => (error = shownOf(err)))
  }
  onMount(() => {
    // Space plays, as everywhere films are cut, unless someone is writing or on a control.
    const keys = (e: KeyboardEvent) => {
      const on = e.target as HTMLElement
      if (e.code !== 'Space' || on.closest('input,textarea,select,button,a,[role=dialog],[contenteditable]')) return
      e.preventDefault()
      toggle()
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })
  /** A cut someone picked is shown complete, as its words and pictures will stand; playing begins at its beginning. */
  let begin: number | null = null
  function pick(id: string) {
    picked = id
    const place = placeCuts(film).find((p) => p.id === id)
    if (!place || playing) return
    const chosen = film.cuts[place.index]!
    const leaves = Math.min(...chosen.moves.filter((x) => x.kind === 'leave').map((x) => place.start + x.at * beat))
    player.seek('file' in chosen.slide ? place.start : Math.max(place.start, Math.min(place.end, leaves) - 0.1))
    begin = place.start
  }
  function seek(seconds: number) {
    begin = null
    player.seek(seconds)
  }
  function openCue(c: Cue) {
    const sound = kit.sounds.find((s) => s.id === c.sound)
    if (sound) void player.strike(sound)
    if (c.of && 'cue' in c.of) cueOpen = c.of.cue
    else if (c.of) picked = c.of.cut
  }
  /** Where the playhead stands, on a quarter beat. */
  const beatNow = $derived(Math.round((at / beat) * 4) / 4)
  const under = $derived(placeCuts(film).findLast((p) => at >= p.start - 0.001) ?? placeCuts(film)[0]!)
  const splitAt = $derived(Math.round(((at - under.start) / beat) * 4) / 4)
  const canSplit = $derived(splitAt > 0 && splitAt < film.cuts[under.index]!.beats)
  function split() {
    const newId = freshId(film, under.id)
    edit({ do: 'split_cut', cut: under.id, at: splitAt, newId })
    picked = newId
  }
  function addCut() {
    const id = freshId(film, 'cut')
    edit({ do: 'add_cut', cut: cutSchema.parse({ id, beats: 4, slide: { note: m.brand_video_note_first() } }), after: cut.id })
    pick(id)
  }
  function addSound(id: string) {
    const sound = kit.sounds.find((s) => s.id === id)!
    void player.strike(sound)
    edit({ do: 'add_cue', cue: cueSchema.parse({ sound: id, at: Math.min(beatNow, total / beat) }) })
    cueOpen = film.cues.length - 1
  }

  async function finish(networks: Parameters<FilmApi['render']>[1]) {
    if (!(await store())) return
    started = (await api.render(stored.id, networks)).render
  }
  async function remove() {
    try {
      await store()
      await api.remove(stored.id)
      await goto(resolve('/brand/video' as '/brand'))
    } catch (err) {
      error = shownOf(err)
    }
  }
  const LISTEN_NAME: Record<Listen, () => string> = { all: m.brand_video_listen_all, effects: m.brand_video_sounds, music: m.brand_video_music, voice: m.brand_video_voices }
</script>

<div class="@container flex min-w-0 flex-col gap-4" data-testid="film-editor">
  <header class="flex flex-wrap items-center justify-between gap-3">
    <div class="flex min-w-0 items-center gap-2">
      <Button variant="ghost" size="icon" href={resolve('/brand/video' as '/brand')} aria-label={m.brand_video_all()} title={m.brand_video_all()}><ArrowLeft /></Button>
      <div class="flex min-w-0 flex-col">
        <Heading level={2}>{film.name}</Heading>
        <Text as="p" size="small" tone="muted">
          {m.brand_video_meta({ format: formatLabel(film.format), seconds: amount(Math.round(total * 10) / 10, uiLocale()), bpm: film.bpm })} · {sent || waiting.length ? m.brand_video_storing() : m.brand_video_stored()}
        </Text>
      </div>
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <Button variant="ghost" size="icon" disabled={stepping || (back.length === 0 && base.version <= mine)} aria-label={m.brand_video_undo()} title={m.brand_video_undo()} onclick={() => step('back')}><Undo /></Button>
      <Button variant="ghost" size="icon" disabled={stepping || ahead.length === 0} aria-label={m.brand_video_redo()} title={m.brand_video_redo()} onclick={() => step('ahead')}><Redo /></Button>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger>
          {#snippet child({ props })}<Button {...props} variant="ghost" size="icon" aria-label={m.brand_video_more()}><Ellipsis /></Button>{/snippet}
        </DropdownMenu.Trigger>
        <DropdownMenu.Content align="end">
          <DropdownMenu.Item onclick={() => (dialog = 'template')}><Copy />{m.brand_video_template()}</DropdownMenu.Item>
          <DropdownMenu.Separator />
          <DropdownMenu.Item variant="destructive" onclick={remove}><Trash />{m.brand_video_remove()}</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Root>
      <Button variant="outline" onclick={() => (dialog = 'handover')}>{m.brand_video_handover()}</Button>
      <Button disabled={busy} onclick={() => (dialog = 'finish')}>{m.brand_video_finish()}</Button>
    </div>
  </header>

  {#if making}
    <div class="flex flex-wrap items-center gap-2" role="status" data-testid="film-render">
      {#if busy}
        <Badge variant="outline" dot="wait">{m.brand_video_making({ percent: Math.round(making.progress * 100) })}</Badge>
        <Text size="small" tone="muted">{m.brand_video_making_hint()}</Text>
      {:else if making.status === 'failed'}
        <Badge variant="outline" dot="bad">{m.brand_video_failed()}</Badge>
        <Text size="small" tone="muted">{making.problem}</Text>
      {:else}
        <Badge variant="outline" dot="on">{m.brand_video_made()}</Badge>
        {#if making.postId}<Button variant="link" href={`${resolve('/brand/social' as '/brand')}?post=${making.postId}`}>{m.brand_video_open_post()}</Button>{/if}
        {#if making.version < base.version}<Text size="small" tone="muted">{m.brand_video_made_before()}</Text>{/if}
      {/if}
    </div>
  {/if}
  {#if error}<ErrorNotice error={error.error} agent={error.agent} attempted="Cutting a film (Brand › Video)" />{/if}

  <!-- Side by side the picture sets the height and a long cut scrolls in its own card, so the timeline stays in sight. -->
  <div class="grid gap-4 @3xl:min-h-[30rem] @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
    <div class="flex min-w-0 flex-col items-center justify-center gap-3 rounded-lg bg-muted p-4">
      <Stage {player} {shown} label={playing ? m.brand_video_pause() : m.brand_video_play()} ontoggle={toggle} />
      {#if notes.length}
        <ul class="flex w-full flex-col gap-1" data-testid="film-notes">
          {#each notes as note (note)}<li><Text as="p" size="small" tone="muted">{note}</Text></li>{/each}
        </ul>
      {/if}
    </div>
    <div class="relative min-w-0 overflow-hidden rounded-lg bg-card">
      <div class="@container p-4 @3xl:absolute @3xl:inset-0 @3xl:overflow-y-auto">
        <CutPanel {film} {cut} {view} {files} {kit} onedit={edit} onhear={(s) => void player.strike(s)} onpick={(id) => (picked = id)} />
      </div>
    </div>
  </div>

  <section class="flex min-w-0 flex-col gap-4 rounded-lg bg-card p-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-2">
        <Button size="icon" aria-label={playing ? m.brand_video_pause() : m.brand_video_play()} onclick={toggle}>{#if playing}<Pause />{:else}<Play />{/if}</Button>
        <Text size="mono" tone="muted">{m.brand_video_clock({ at: clock(at), total: clock(total) })}</Text>
      </div>
      <PillTabs
        role="group"
        label={m.brand_video_listen()}
        tabs={LISTEN.map((id) => ({ id, label: LISTEN_NAME[id]() }))}
        current={listen}
        onselect={(to) => {
          listen = to
          player.listen(to)
        }}
      />
      <div class="flex flex-wrap items-center gap-2">
        <Button variant="outline" disabled={!canSplit} title={m.brand_video_split_hint()} onclick={split}><Scissors />{m.brand_video_split()}</Button>
        <Button variant="outline" onclick={addCut}><Plus />{m.brand_video_cut_add()}</Button>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger>
            {#snippet child({ props })}<Button {...props} variant="outline"><Plus />{m.brand_video_sound()}</Button>{/snippet}
          </DropdownMenu.Trigger>
          <DropdownMenu.Content align="end">
            {#each kit.sounds as s (s.id)}<DropdownMenu.Item onclick={() => addSound(s.id)}>{s.name}</DropdownMenu.Item>{/each}
          </DropdownMenu.Content>
        </DropdownMenu.Root>
      </div>
    </div>
    <Timeline
      {film}
      {view}
      {files}
      {kit}
      {heard}
      {at}
      cut={cut.id}
      cue={cueOpen}
      onseek={seek}
      onpick={pick}
      onlength={(id, beats) => edit({ do: 'set_cut', cut: id, beats })}
      oncue={openCue}
    />
    {#if cue && cueOpen !== null}
      {@const index = cueOpen}
      <div class="@container">
        <div class="grid items-end gap-3 @md:grid-cols-[repeat(3,minmax(0,12rem))_max-content]" data-testid="film-cue">
          <div class="flex min-w-0 flex-col gap-1.5">
            <Label for="film-cue-sound">{m.brand_video_sound_hand()}</Label>
            <NativeSelect containerClass="w-full"
              id="film-cue-sound"
              value={cue.sound}
              onchange={(e) => {
                const sound = e.currentTarget.value
                edit({ do: 'set_cue', cue: index, to: { ...cue, sound } })
                void player.strike(kit.sounds.find((s) => s.id === sound)!)
              }}
            >
              {#each kit.sounds as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
            </NativeSelect>
          </div>
          <NumberField id="film-cue-at" label={m.brand_video_move_at()} value={cue.at + 1} min={1} max={400} onchange={(on) => edit({ do: 'set_cue', cue: index, to: { ...cue, at: on - 1 } })} />
          <NumberField id="film-cue-db" label={m.brand_video_loud()} value={cue.db} min={-60} max={12} step={1} onchange={(db) => edit({ do: 'set_cue', cue: index, to: { ...cue, db } })} />
          <Button
            variant="ghost"
            onclick={() => {
              cueOpen = null
              edit({ do: 'remove_cue', cue: index })
            }}>{m.brand_video_sound_remove()}</Button
          >
        </div>
      </div>
    {/if}
  </section>

  <SoundPanel {film} {files} onedit={edit} />
</div>

{#if dialog === 'finish'}<FilmFinishDialog again={making?.postId != null} onfinish={finish} onclose={() => (dialog = null)} />{/if}
{#if dialog === 'handover'}<FilmHandoverDialog filmId={stored.id} {film} design={view.design} {api} ready={store} onclose={() => (dialog = null)} />{/if}
{#if dialog === 'template'}<FilmNewDialog {api} from={{ id: stored.id, name: film.name }} onclose={() => (dialog = null)} />{/if}
