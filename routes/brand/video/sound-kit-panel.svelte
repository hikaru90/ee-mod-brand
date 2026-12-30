<script lang="ts">
  import { Button, Heading, Item, Text, type ShownError, ErrorNotice } from 'eigen-sdk/official/ui'
  import Pencil from '@lucide/svelte/icons/pencil'
  import Volume from '@lucide/svelte/icons/volume-2'
  import { onDestroy } from 'svelte'
  import type { FilmApi } from '../../../film/film-api'
  import { RATE } from '../../../film/sound/dsp'
  import { hearSound } from '../../../film/sound/hear'
  import type { KitSound, SoundKit } from '../../../film/types'
  import { moveName } from '../../../ui/film/names'
  import { m } from '../../../ui/m'
  import { brandShownError } from '../brand-errors'
  import SoundDialog from './sound-dialog.svelte'

  /** The company's sounds, each with one job, like the colours of the design system. */
  let { kit, canEdit, api }: { kit: SoundKit; canEdit: boolean; api: FilmApi } = $props()
  let editing = $state.raw<KitSound | null>(null)
  let error = $state.raw<ShownError | null>(null)

  let context: AudioContext | null = null
  let step = 0
  async function hear(sound: KitSound) {
    error = null
    try {
      context ??= new AudioContext({ sampleRate: RATE })
      if (context.state !== 'running') await context.resume()
      hearSound(context, sound, step++)
    } catch (err) {
      error = brandShownError(err)
    }
  }
  onDestroy(() => void context?.close())
  /** The moves that make this sound by themselves. */
  const madeBy = (sound: KitSound) => Object.entries(kit.moves).filter(([, id]) => id === sound.id).map(([kind]) => moveName(kind as keyof SoundKit['moves'])).join(', ')
  const about = (sound: KitSound) => [sound.use, ...(madeBy(sound) ? [m.brand_video_made_by({ moves: madeBy(sound) })] : [])].join(' · ')
</script>

<section class="flex min-w-0 flex-col gap-4">
  <header class="flex min-w-0 flex-col gap-1">
    <Heading level={2}>{m.brand_video_kit()}</Heading>
    <Text as="p" tone="muted">{m.brand_video_kit_hint()}</Text>
  </header>
  {#if error}<ErrorNotice error={error.error} agent={error.agent} attempted="Hearing a sound of the kit (Brand › Video)" />{/if}
  <Item.Group class="grid gap-2 @2xl:grid-cols-2 @5xl:grid-cols-3" data-testid="sound-kit">
    {#each kit.sounds as sound (sound.id)}
      <Item.Root variant="outline" class="flex-nowrap bg-card">
        <Item.Media><Button variant="outline" size="icon" aria-label={m.brand_video_hear({ name: sound.name })} onclick={() => hear(sound)}><Volume /></Button></Item.Media>
        <Item.Content class="min-w-0">
          <Item.Title>{sound.name}</Item.Title>
          <Item.Description>{about(sound)}</Item.Description>
        </Item.Content>
        {#if canEdit}
          <Item.Actions><Button variant="ghost" size="icon" aria-label={m.brand_video_sound_change({ name: sound.name })} title={m.brand_video_sound_change({ name: sound.name })} onclick={() => (editing = sound)}><Pencil /></Button></Item.Actions>
        {/if}
      </Item.Root>
    {/each}
  </Item.Group>
</section>

{#if editing}<SoundDialog sound={editing} {kit} {api} onhear={hear} onclose={() => (editing = null)} />{/if}
