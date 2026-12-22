<script lang="ts">
  /** The previewed style's typefaces (server/preview-fonts.ts): @font-face rules only, so nothing they do reaches the app. */
  let { css }: { css: string } = $props()
  // The tag is put together from parts: a literal one in the markup would be read as this component's own style block.
  const sheet = $derived('<' + `style data-brand-preview-fonts>${css.replace(/<\//g, '<\\/')}</` + 'style>')
</script>

<svelte:head>
  {#if css}
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- the box's own @font-face rules (font cache), no person's text -->
    {@html sheet}
  {/if}
</svelte:head>
