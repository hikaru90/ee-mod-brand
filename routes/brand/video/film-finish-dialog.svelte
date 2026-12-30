<script lang="ts">
  import { Button, Dialog, ErrorNotice, Label, type ShownError } from 'eigen-sdk/official/ui'
  import { SOCIAL_NETWORK_LABELS, SOCIAL_NETWORKS, type SocialNetwork } from '../../../social/types'
  import { m } from '../../../ui/m'
  import { brandShownError } from '../brand-errors'

  /** The film becomes a video and a draft in Social. Nothing is posted. */
  let { again, onfinish, onclose }: { again: boolean; onfinish: (networks: SocialNetwork[]) => Promise<void>; onclose: () => void } = $props()
  let networks = $state<SocialNetwork[]>(['instagram', 'linkedin'])
  let busy = $state(false)
  let error = $state.raw<ShownError | null>(null)
  const toggle = (n: SocialNetwork) => (networks = networks.includes(n) ? networks.filter((x) => x !== n) : SOCIAL_NETWORKS.filter((x) => x === n || networks.includes(x)))

  async function submit(e: SubmitEvent) {
    e.preventDefault()
    busy = true
    error = null
    try {
      await onfinish(networks)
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
    <form class="flex min-w-0 flex-col gap-4" onsubmit={submit}>
      <Dialog.Header>
        <Dialog.Title>{m.brand_video_finish()}</Dialog.Title>
        <Dialog.Description>{again ? m.brand_video_finish_again() : m.brand_video_finish_hint()}</Dialog.Description>
      </Dialog.Header>
      {#if !again}
        <div class="flex flex-col gap-2">
          <Label id="film-networks">{m.brand_social_networks()}</Label>
          <div class="flex flex-wrap items-center gap-2" role="group" aria-labelledby="film-networks">
            {#each SOCIAL_NETWORKS as n (n)}
              <Button variant={networks.includes(n) ? 'secondary' : 'ghost'} aria-pressed={networks.includes(n)} onclick={() => toggle(n)}>{SOCIAL_NETWORK_LABELS[n]}</Button>
            {/each}
          </div>
        </div>
      {/if}
      {#if error}<ErrorNotice error={error.error} agent={error.agent} attempted="Finishing a film (Brand › Video)" />{/if}
      <Dialog.Footer>
        <Button variant="ghost" disabled={busy} onclick={onclose}>{m.brand_persona_cancel()}</Button>
        <Button type="submit" disabled={busy || networks.length === 0}>{m.brand_video_finish_go()}</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
