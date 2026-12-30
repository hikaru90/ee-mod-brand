<script lang="ts">
  import { Button, Checkbox, Dialog, ErrorNotice, Input, invalidateAll, Label, NativeSelect, Text, type ShownError } from 'eigen-sdk/official/ui'
  import Volume from '@lucide/svelte/icons/volume-2'
  import { untrack } from 'svelte'
  import type { FilmApi } from '../../../film/film-api'
  import { kitSoundSchema, MOVE_KINDS, SOUND_RECIPES, type KitSound, type MoveKind, type SoundKit, type SoundRecipe } from '../../../film/types'
  import { moveName, recipeName } from '../../../ui/film/names'
  import NumberField from '../../../ui/film/number-field.svelte'
  import { m } from '../../../ui/m'
  import { brandShownError } from '../brand-errors'

  /** One sound of the kit: what it is made of, how it sounds, and which movements make it. */
  let { sound, kit, api, onhear, onclose }: { sound: KitSound; kit: SoundKit; api: FilmApi; onhear: (sound: KitSound) => void; onclose: () => void } = $props()
  // The dialog is opened anew for every sound, so its fields start from it once.
  let now = $state(untrack(() => structuredClone($state.snapshot(sound)) as KitSound))
  let moves = $state(untrack(() => MOVE_KINDS.filter((k) => kit.moves[k] === sound.id)))
  let busy = $state(false)
  let error = $state.raw<ShownError | null>(null)
  const change = (to: Partial<KitSound>) => {
    now = { ...now, ...to }
    onhear($state.snapshot(now) as KitSound)
  }

  async function submit(e: SubmitEvent) {
    e.preventDefault()
    busy = true
    error = null
    try {
      const kinds = Object.fromEntries(MOVE_KINDS.flatMap((k): [MoveKind, string | null][] => (moves.includes(k) ? [[k, sound.id]] : kit.moves[k] === sound.id ? [[k, null]] : [])))
      await api.saveSounds({ sounds: [kitSoundSchema.parse($state.snapshot(now))], moves: kinds })
      await invalidateAll()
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
    <form class="@container flex min-w-0 flex-col gap-4" onsubmit={submit} data-testid="sound-edit">
      <Dialog.Header>
        <Dialog.Title>{m.brand_video_sound_change({ name: sound.name })}</Dialog.Title>
        <Dialog.Description>{m.brand_video_sound_change_hint()}</Dialog.Description>
      </Dialog.Header>
      <div class="grid gap-3 @md:grid-cols-2">
        <div class="flex min-w-0 flex-col gap-1.5">
          <Label for="sound-name">{m.brand_video_name()}</Label>
          <Input id="sound-name" bind:value={now.name} required maxlength={80} />
        </div>
        <div class="flex min-w-0 flex-col gap-1.5">
          <Label for="sound-recipe">{m.brand_video_recipe()}</Label>
          <NativeSelect containerClass="w-full" id="sound-recipe" value={now.recipe} onchange={(e) => change({ recipe: e.currentTarget.value as SoundRecipe })}>
            {#each SOUND_RECIPES as r (r)}<option value={r}>{recipeName(r)}</option>{/each}
          </NativeSelect>
        </div>
      </div>
      <div class="flex min-w-0 flex-col gap-1.5">
        <Label for="sound-use">{m.brand_video_sound_use()}</Label>
        <Input id="sound-use" bind:value={now.use} maxlength={300} />
      </div>
      <div class="grid grid-cols-3 gap-3">
        <NumberField id="sound-bright" label={m.brand_video_bright()} value={Math.round(now.bright * 100)} min={0} max={100} step={5} onchange={(v) => change({ bright: v / 100 })} />
        <NumberField id="sound-room" label={m.brand_video_room()} value={Math.round(now.room * 100)} min={0} max={100} step={5} onchange={(v) => change({ room: v / 100 })} />
        <NumberField id="sound-db" label={m.brand_video_loud()} value={now.db} min={-60} max={12} step={1} onchange={(db) => change({ db })} />
      </div>
      <div class="flex flex-col gap-2">
        <Text id="sound-moves">{m.brand_video_sound_moves()}</Text>
        <div class="grid grid-cols-2 gap-2 @md:grid-cols-3" role="group" aria-labelledby="sound-moves">
          {#each MOVE_KINDS as kind (kind)}
            <div class="flex items-center gap-2">
              <Checkbox id="sound-move-{kind}" checked={moves.includes(kind)} onCheckedChange={(on: boolean) => (moves = on ? [...moves, kind] : moves.filter((k) => k !== kind))} />
              <Label for="sound-move-{kind}">{moveName(kind)}</Label>
            </div>
          {/each}
        </div>
      </div>
      {#if error}<ErrorNotice error={error.error} agent={error.agent} attempted="Changing a sound of the kit (Brand › Video)" />{/if}
      <Dialog.Footer>
        <Button variant="outline" onclick={() => onhear($state.snapshot(now) as KitSound)}><Volume />{m.brand_video_hear_go()}</Button>
        <Button variant="ghost" disabled={busy} onclick={onclose}>{m.brand_persona_cancel()}</Button>
        <Button type="submit" disabled={busy || now.name.trim() === ''}>{m.brand_video_save()}</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
