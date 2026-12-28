<script lang="ts">
  /** A part or an email in a frame that runs nothing; `fit` makes the frame as tall as what is in it. */
  let { html, title, fit = false, class: className = '' }: { html: string; title: string; fit?: boolean; class?: string } = $props()
  let frame = $state<HTMLIFrameElement | null>(null)
  let height = $state<number | null>(null)

  function measure() {
    const body = frame?.contentDocument?.body
    if (fit && body) height = body.scrollHeight
  }
  /** Once it is there, and again when its fonts are. */
  function loaded() {
    measure()
    void frame?.contentDocument?.fonts.ready.then(measure)
  }
</script>

<svelte:window onresize={measure} />

<iframe
  bind:this={frame}
  {title}
  srcdoc={html}
  sandbox="allow-same-origin"
  loading="lazy"
  tabindex="-1"
  onload={loaded}
  class="pointer-events-none block w-full border-0 {className}"
  style:height={fit ? `${height ?? 320}px` : undefined}
></iframe>
