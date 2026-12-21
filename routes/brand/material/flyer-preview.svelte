<script lang="ts">
  import { formatById } from './formats'
  import MaterialCanvas from './material-canvas.svelte'
  import MaterialCta from './material-cta.svelte'
  import MaterialMark from './material-mark.svelte'

  /**
   * A digital flyer (A5 portrait) rendered from the active visual set's tokens.
   * The copy is the owner's own words.
   */
  let {
    setName,
    logoUrl = null,
    cssVars,
    darkCssVars,
    mode,
    headline,
    body,
    cta,
  }: {
    setName: string
    /** The company logo, placed in place of the style mark. */
    logoUrl?: string | null
    cssVars: Record<string, string>
    darkCssVars: Record<string, string> | null
    mode: 'light' | 'dark'
    headline: string
    body: string
    cta: string
  } = $props()

  const format = formatById('flyer-a5')
</script>

<MaterialCanvas
  {cssVars}
  {darkCssVars}
  {mode}
  {format}
  testid="flyer"
  class="max-w-md flex-col justify-between p-8"
>
  <header><MaterialMark {setName} {logoUrl} /></header>
  <div class="flex flex-col gap-4">
    <p class="font-display leading-tight break-words" style="font-size: 2.25rem">{headline}</p>
    <p class="break-words text-foreground/75" style="font-size: 1rem; line-height: 1.5rem">{body}</p>
  </div>
  <footer class="flex flex-col gap-3">
    <MaterialCta {cta} />
    <div class="h-1.5 w-full rounded-full bg-accent" aria-hidden="true"></div>
  </footer>
</MaterialCanvas>
