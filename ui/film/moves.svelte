<script lang="ts">
  import { Button, DropdownMenu, Item, Label, NativeSelect, Text, uiLocale } from 'eigen-sdk/official/ui'
  import ChevronDown from '@lucide/svelte/icons/chevron-down'
  import Plus from '@lucide/svelte/icons/plus'
  import Volume from '@lucide/svelte/icons/volume-2'
  import type { Design } from '../../design/types'
  import type { FilmOp } from '../../film/edit'
  import { MOVE_KINDS, moveSchema, type Cut, type KitSound, type Move, type MoveKind, type SoundKit } from '../../film/types'
  import { m } from '../m'
  import { amount, moveName, targetName, targetsOf } from './names'
  import NumberField from './number-field.svelte'

  /** What moves in a cut, one line each; opening a line changes it. Every move brings its sound along. */
  let { cut, design, kit, onedit, onhear }: { cut: Cut; design: Design; kit: SoundKit; onedit: (...ops: FilmOp[]) => void; onhear: (sound: KitSound) => void } = $props()

  let open = $state<number | null>(null)
  const targets = $derived(targetsOf(cut, design))
  const soundOf = (move: Move): KitSound | null => {
    const id = move.sound === undefined ? kit.moves[move.kind] : move.sound
    return kit.sounds.find((s) => s.id === id) ?? null
  }
  const there = (move: Move) => targets.some((t) => t.target === move.target) || (move.target.startsWith('.') && !move.target.startsWith('.t-'))
  const change = (index: number, to: Partial<Move>) => {
    const next = { ...cut.moves[index]!, ...to }
    // Only a free movement has stops.
    if (next.kind !== 'track') delete next.frames
    onedit({ do: 'set_move', cut: cut.id, move: index, to: next })
  }
  function chooseSound(index: number, value: string) {
    const { sound: _sound, ...rest } = cut.moves[index]!
    const next: Move = value === 'kit' ? rest : { ...rest, sound: value === 'none' ? null : value }
    onedit({ do: 'set_move', cut: cut.id, move: index, to: next })
    const heard = soundOf(next)
    if (heard) onhear(heard)
  }
  function add(target: string) {
    const last = Math.max(-1, ...cut.moves.map((x) => x.at))
    onedit({ do: 'add_move', cut: cut.id, move: moveSchema.parse({ target, kind: target.startsWith('.') ? 'rise' : 'pop', at: Math.min(last + 1, Math.max(0, cut.beats - 0.5)), for: 0.6 }) })
    open = cut.moves.length
  }
  function remove(index: number) {
    open = null
    onedit({ do: 'remove_move', cut: cut.id, move: index })
  }
</script>

<div class="flex flex-col gap-2" data-testid="film-moves">
  <Text as="p" class="font-medium">{m.brand_video_moves()}</Text>
  {#if cut.moves.length}
    <Item.Group class="gap-1">
      {#each cut.moves as move, i (i)}
        {@const sound = soundOf(move)}
        <div class="flex flex-col">
          <div class="flex items-center gap-1">
            <Item.Root variant="muted" class="min-w-0 flex-1">
              {#snippet child({ props })}
                <button type="button" {...props} aria-expanded={open === i} onclick={() => (open = open === i ? null : i)}>
                  <Item.Content>
                    <Item.Title>{m.brand_video_move_line({ name: targetName(move.target, design), move: moveName(move.kind) })}</Item.Title>
                    <Item.Description>
                      {there(move) ? m.brand_video_move_when({ beat: amount(move.at + 1, uiLocale()), sound: sound?.name ?? m.brand_video_silent() }) : m.brand_video_move_gone()}
                    </Item.Description>
                  </Item.Content>
                  <Item.Actions><ChevronDown class="size-4 transition-transform {open === i ? 'rotate-180' : ''}" /></Item.Actions>
                </button>
              {/snippet}
            </Item.Root>
            <Button variant="ghost" size="icon" disabled={!sound} aria-label={m.brand_video_hear({ name: sound?.name ?? '' })} title={sound?.name} onclick={() => sound && onhear(sound)}><Volume /></Button>
          </div>
          {#if open === i}
            <div class="grid grid-cols-2 gap-3 pt-2 pb-4 @md:grid-cols-3">
              <div class="flex min-w-0 flex-col gap-1.5">
                <Label for="move-part-{i}">{m.brand_video_move_part()}</Label>
                <NativeSelect containerClass="w-full" id="move-part-{i}" value={move.target} onchange={(e) => change(i, { target: e.currentTarget.value, nth: undefined })}>
                  {#if !targets.some((t) => t.target === move.target)}<option value={move.target}>{targetName(move.target, design)}</option>{/if}
                  {#each targets as t (t.target)}<option value={t.target}>{t.name}</option>{/each}
                </NativeSelect>
              </div>
              <div class="flex min-w-0 flex-col gap-1.5">
                <Label for="move-kind-{i}">{m.brand_video_move_how()}</Label>
                <NativeSelect containerClass="w-full" id="move-kind-{i}" value={move.kind} onchange={(e) => change(i, { kind: e.currentTarget.value as MoveKind })}>
                  {#each MOVE_KINDS.filter((k) => k !== 'track' || move.kind === 'track') as kind (kind)}<option value={kind}>{moveName(kind)}</option>{/each}
                </NativeSelect>
              </div>
              <div class="flex min-w-0 flex-col gap-1.5">
                <Label for="move-sound-{i}">{m.brand_video_sound()}</Label>
                <NativeSelect containerClass="w-full" id="move-sound-{i}" value={move.sound === undefined ? 'kit' : (move.sound ?? 'none')} onchange={(e) => chooseSound(i, e.currentTarget.value)}>
                  <option value="kit">{m.brand_video_sound_kit({ name: kit.sounds.find((s) => s.id === kit.moves[move.kind])?.name ?? m.brand_video_silent() })}</option>
                  <option value="none">{m.brand_video_silent()}</option>
                  {#each kit.sounds as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
                </NativeSelect>
              </div>
              <NumberField id="move-at-{i}" label={m.brand_video_move_at()} value={move.at + 1} min={1} max={cut.beats + 1} onchange={(at) => change(i, { at: at - 1 })} />
              <NumberField id="move-for-{i}" label={m.brand_video_move_for()} value={move.for} min={0.1} max={64} step={0.1} onchange={(beats) => change(i, { for: beats })} />
              <NumberField id="move-gap-{i}" label={m.brand_video_move_gap()} value={move.stagger} min={0} max={16} step={0.125} onchange={(stagger) => change(i, { stagger })} />
              <NumberField id="move-db-{i}" label={m.brand_video_loud()} value={move.db} min={-60} max={12} step={1} disabled={!sound} onchange={(db) => change(i, { db })} />
              <div class="flex items-end"><Button variant="ghost" onclick={() => remove(i)}>{m.brand_video_move_remove()}</Button></div>
            </div>
          {/if}
        </div>
      {/each}
    </Item.Group>
  {:else}
    <Text as="p" size="small" tone="muted">{m.brand_video_moves_none()}</Text>
  {/if}
  {#if targets.length}
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        {#snippet child({ props })}<Button {...props} variant="outline" class="self-start"><Plus />{m.brand_video_move_add()}</Button>{/snippet}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="start">
        {#each targets as t (t.target)}<DropdownMenu.Item onclick={() => add(t.target)}>{t.name}</DropdownMenu.Item>{/each}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  {/if}
</div>
