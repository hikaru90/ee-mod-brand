import { textOf } from '../guide/progress'
import { liveGuideDecide } from '../guide/review'
import { liveGuideStore } from '../guide/tools'
import { defaultDesignAssetStore } from '../design/assets'
import { createDesignService, type DesignDeps, type DesignService } from '../design/service'
import { defaultBrandStore } from '../store'
import { styleFontCss } from './style-fonts'
import { currentCompanyLogo } from './material'

/** The live wiring of the design system: the brand tables, the company logo, the box's fonts, the decision model and the headless browser (loaded when a piece is drawn). */
export function liveDesignDeps(): DesignDeps {
  const assets = defaultDesignAssetStore()
  return {
    sets: defaultBrandStore(),
    assets,
    logo: currentCompanyLogo,
    companyName: async () => {
      const guide = await (await liveGuideStore()).open()
      return guide ? textOf(guide, 'name').trim() : ''
    },
    fontCss: (families, how) => styleFontCss(families, how, assets),
    decide: liveGuideDecide,
    withBrowser: async (run) => (await import('../design/render')).withBrowser(run),
    draw: async (...args) => (await import('../design/render')).drawPiece(...args),
    film: async (...args) => (await import('../design/video')).videoPiece(...args),
  }
}

export const liveDesign = (): DesignService => createDesignService(liveDesignDeps())
