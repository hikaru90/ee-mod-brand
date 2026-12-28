<script lang="ts">
  import { Badge } from 'eigen-sdk/official/ui'
  import type { PersonaBasis } from '../../../personas/types'
  import { m } from '../../../ui/m'

  /** What a line rests on. A guess is hollow: it is not filled in yet. */
  let { basis }: { basis: PersonaBasis } = $props()
</script>

{#if basis === 'first_hand'}
  <Badge variant="muted" dot="on">{m.brand_persona_basis_first_hand()}</Badge>
{:else if basis === 'study'}
  <Badge variant="muted"><span class="size-1.5 shrink-0 rounded-full bg-foreground" aria-hidden="true"></span>{m.brand_persona_basis_study()}</Badge>
{:else}
  <Badge variant="outline"><span class="size-1.5 shrink-0 rounded-full border border-muted-foreground" aria-hidden="true"></span>{m.brand_persona_basis_guess()}</Badge>
{/if}
