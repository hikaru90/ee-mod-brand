<script lang="ts">
  import type { PersonaPortrait } from '../../../personas/types'

  /**
   * A persona's drawn portrait: plainly a drawing, never a photo, so nobody takes an invented person for a
   * real one. Fixed colours: it is a picture, the same in light and dark. Decorative; the name stands beside it.
   */
  let { portrait, class: className = '' }: { portrait: PersonaPortrait; class?: string } = $props()

  const LOOK: Record<PersonaPortrait, { ground: string; top: string; skin: string; neck: string }> = {
    bob: { ground: '#d6d5cb', top: '#111111', skin: '#e9bd9b', neck: '#d9a985' },
    beard: { ground: '#c9ced4', top: '#46566b', skin: '#f0cdb1', neck: '#dfb797' },
    bun: { ground: '#e6d9c3', top: '#8a6457', skin: '#b97f5b', neck: '#a56d4b' },
    curls: { ground: '#dcedf3', top: '#3b3b3b', skin: '#8d5a3c', neck: '#7a4b31' },
    short: { ground: '#fbd0c2', top: '#5d6b52', skin: '#edc4a3', neck: '#dbae8b' },
    bald: { ground: '#dfe3d8', top: '#2f4a5c', skin: '#d9a47d', neck: '#c68f69' },
  }
  const look = $derived(LOOK[portrait])
</script>

<svg viewBox="0 0 200 200" class={className} aria-hidden="true">
  <rect width="200" height="200" fill={look.ground} />
  {#if portrait === 'bob'}
    <path d="M58 92c0-36 18-54 42-54s42 18 42 54v44H58z" fill="#3a2a22" />
  {:else if portrait === 'bun'}
    <circle cx="100" cy="42" r="19" fill="#1c1715" />
  {:else if portrait === 'curls'}
    <g fill="#17110e">
      <circle cx="70" cy="72" r="20" /><circle cx="86" cy="54" r="20" /><circle cx="108" cy="50" r="21" />
      <circle cx="128" cy="66" r="20" /><circle cx="62" cy="94" r="16" /><circle cx="138" cy="92" r="16" />
    </g>
  {/if}
  <path d="M30 200c2-40 32-56 70-56s68 16 70 56z" fill={look.top} />
  <path d="M84 122h32v28c0 9-7 15-16 15s-16-6-16-15z" fill={look.neck} />
  <ellipse cx="100" cy="94" rx="33" ry="40" fill={look.skin} />
  {#if portrait === 'bob'}
    <path d="M65 92c0-30 14-44 36-44 20 0 34 14 34 44-8-6-14-16-18-28-10 14-30 22-52 28z" fill="#3a2a22" />
  {:else if portrait === 'beard'}
    <path d="M66 86c-2-28 14-42 35-42s36 14 33 42c-4-10-8-16-13-19-14 5-32 5-43 0-5 4-9 10-12 19z" fill="#8b8782" />
    <path d="M68 102c2 24 14 36 32 36s30-12 32-36c-4 8-8 12-14 13-6-4-30-4-36 0-6-1-10-5-14-13z" fill="#a09c96" />
    <g fill="none" stroke="#111111" stroke-width="2.4"><circle cx="86" cy="96" r="10" /><circle cx="114" cy="96" r="10" /><path d="M96 96h8" /></g>
  {:else if portrait === 'bun'}
    <path d="M66 88c-1-30 14-42 34-42s35 12 34 42c-6-16-16-26-34-26s-28 10-34 26z" fill="#1c1715" />
    <circle cx="66" cy="108" r="3.5" fill="#ffc800" /><circle cx="134" cy="108" r="3.5" fill="#ffc800" />
  {:else if portrait === 'curls'}
    <path d="M68 82c4-22 16-32 33-32s28 10 31 32c-8-8-18-12-31-12s-24 4-33 12z" fill="#17110e" />
  {:else if portrait === 'short'}
    <path d="M66 88c-4-30 14-46 38-44 22 1 34 18 30 44-3-9-7-15-12-20-16 2-32-1-42-7-6 6-11 14-14 27z" fill="#b5773f" />
  {:else}
    <path d="M67 90c-1 14 2 26 8 34 6 9 15 14 25 14s19-5 25-14c6-8 9-20 8-34-3 14-9 21-16 24-6-5-28-5-34 0-7-3-13-10-16-24z" fill="#4a3428" />
  {/if}
  <g fill="#111111"><circle cx="87" cy="96" r="2.8" /><circle cx="113" cy="96" r="2.8" /></g>
  <path d="M89 114q11 8 22 0" fill="none" stroke="#111111" stroke-width="2.6" stroke-linecap="round" />
</svg>
