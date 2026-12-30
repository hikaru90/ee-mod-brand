<script lang="ts">
  /**
   * A part or an email in a frame that runs nothing. `fit` makes the frame as tall as what is in it; without it
   * the frame keeps its place and something taller is drawn smaller, never cut off.
   */
  let { html, title, fit = false, class: className = '' }: { html: string; title: string; fit?: boolean; class?: string } = $props()
  let frame = $state<HTMLIFrameElement | null>(null)
  let place = $state(0)
  let height = $state<number | null>(null)

  function measure() {
    const body = frame?.contentDocument?.body
    if (!body) return
    if (fit) height = body.scrollHeight
    else {
      // What is in it, not the body: that is always as tall as the frame.
      const space = getComputedStyle(body)
      const inside = [...body.children].reduce((sum, el) => sum + el.getBoundingClientRect().height, 0)
      height = Math.ceil(inside + parseFloat(space.paddingTop) + parseFloat(space.paddingBottom))
    }
  }
  /** Once it is there, and again when its fonts are. */
  function loaded() {
    measure()
    void frame?.contentDocument?.fonts.ready.then(measure)
  }
  const tall = $derived(!fit && height !== null && place > 0 && height > place)
</script>

<svelte:window onresize={measure} />

<!-- Out of the flow unless it fits itself: the place decides the frame's size, never the other way round. -->
<div class="relative overflow-hidden {className}" bind:clientHeight={place}>
  <iframe
    bind:this={frame}
    {title}
    srcdoc={html}
    sandbox="allow-same-origin"
    loading="lazy"
    tabindex="-1"
    onload={loaded}
    class="pointer-events-none block w-full origin-top border-0 {fit ? '' : 'absolute top-0 left-0'}"
    style:height={fit ? `${height ?? 320}px` : tall ? `${height}px` : '100%'}
    style:transform={tall ? `scale(${place / height!})` : undefined}
  ></iframe>
</div>
