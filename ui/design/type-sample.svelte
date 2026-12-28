<script lang="ts">
  import type { DesignType } from '../../design/types'

  /** A text size in its own typeface, drawn at two fifths of what a post shows (the largest at 44 pixels). */
  let { type, cssVars, words }: { type: DesignType; cssVars: Record<string, string>; words: string } = $props()
  const TOKEN = { display: '--font-display', sans: '--font-sans', mono: '--font-mono' } as const
  const family = $derived(cssVars[TOKEN[type.font]] ?? cssVars['--font-sans'])
</script>

<span
  class="block text-pretty break-words"
  style:font-family={family}
  style:font-size="{Math.min(type.canvas * 0.4, 44)}px"
  style:font-weight={type.weight}
  style:line-height={type.lineHeight}
  style:letter-spacing="{type.tracking}em">{words}</span
>
