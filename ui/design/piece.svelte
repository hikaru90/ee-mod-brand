<script lang="ts">
  /**
   * A finished piece (a post at its true pixels) made small enough for the page. The piece is a page of its own
   * in a frame that runs nothing, so its styles never reach the app and the app's never reach it.
   */
  let { html, width, height, title }: { html: string; width: number; height: number; title: string } = $props()
  let shown = $state(0)
</script>

<div class="relative w-full overflow-hidden" style:aspect-ratio="{width} / {height}" bind:clientWidth={shown} data-testid="design-piece">
  {#if shown > 0}
    <iframe
      {title}
      srcdoc={html}
      sandbox="allow-same-origin"
      loading="lazy"
      tabindex="-1"
      class="pointer-events-none absolute top-0 left-0 origin-top-left border-0"
      style:width="{width}px"
      style:height="{height}px"
      style:transform="scale({shown / width})"
    ></iframe>
  {/if}
</div>
