<script lang="ts">
  import type { Snippet } from 'svelte'
  import { Label, Text } from 'eigen-sdk/official/ui'

  /** A labelled field of the editor's forms. */
  let { id, label, hint, children }: { id: string; label: string; hint?: string; children: Snippet } = $props()
</script>

<div class="flex min-w-0 flex-col gap-1.5">
  <Label for={id}>{label}</Label>
  {@render children()}
  {#if hint}<Text as="p" size="small" tone="muted">{hint}</Text>{/if}
</div>
