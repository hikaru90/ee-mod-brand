import { liveOf } from 'eigen-sdk/official'
import { brandContext } from '../context'
import { createFilmService, type FilmService } from '../film/service'
import { defaultFilmStore } from '../film/store'
import { said, say } from '../said'
import { liveDesign } from './design'
import { liveSocial, socialMediaFiles } from './social'
import { styleFontCss } from './style-fonts'

/** The live wiring of Brand › Video: the brand tables, the files next to the Drive, the design system, Social and the headless browser. */
export function liveFilms(): FilmService {
  const social = liveSocial()
  return createFilmService({
    store: defaultFilmStore(),
    blobs: () => socialMediaFiles(),
    design: liveDesign(),
    fontCss: (families, how) => styleFontCss(families, how),
    withBrowser: async (run) => (await import('../design/render')).withBrowser(run),
    engine: () => import('../film/render'),
    posts: social.posts,
    media: social.media,
    changed: () => liveOf(brandContext()).changed(),
  })
}

/** Films someone was finishing when the server stopped: they say so, instead of waiting for ever. */
export const giveUpUnfinishedFilms = (): Promise<void> => defaultFilmStore().giveUpRenders(say(said('brand_film_render_stopped'), 'en'))
