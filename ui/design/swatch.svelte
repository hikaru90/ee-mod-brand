<script lang="ts">
  import { colorOf } from '../../design/view'

  /** A colour of the design system as it is painted (its gradient too). */
  let { value, cssVars }: { value: string; cssVars: Record<string, string> } = $props()
</script>

<span class="size-10 shrink-0 rounded-full border border-border" style:background={colorOf({ cssVars }, value)} aria-hidden="true"></span>
