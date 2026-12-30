<script lang="ts">
  import type { FilmPlayer, Shown } from '../../film/player'
  import { socialFormat, type SocialFormatId } from '../../social/types'

  /** Where the film is shown. The player owns what is in it; a click plays or stops. */
  let { player, shown, label, ontoggle }: { player: FilmPlayer; shown: Shown; label: string; ontoggle: () => void } = $props()
  const size = $derived(socialFormat(shown.film.format))
  const WIDTH: Record<SocialFormatId, string> = { portrait: 'max-w-96', square: 'max-w-md', story: 'max-w-72', landscape: 'max-w-full' }

  function screen(node: HTMLElement, first: Shown) {
    player.mount(node)
    player.show(first)
    return {
      // Letters typed one after the other are drawn together.
      update: (next: Shown) => player.show(next, 160),
      destroy: () => player.destroy(),
    }
  }
</script>

<button type="button" class="block w-full overflow-hidden rounded-lg {WIDTH[shown.film.format]}" aria-label={label} onclick={ontoggle} data-testid="film-stage">
  <div class="relative w-full overflow-hidden bg-card" style:aspect-ratio="{size.width} / {size.height}" use:screen={shown}></div>
</button>
