import { brandFontsOf, fontFamilies } from 'eigen-sdk/official/brand-theme'
import { brandContext } from '../context'
import { assetUrl, defaultDesignAssetStore, type DesignAssetStore } from '../design/assets'

/**
 * The @font-face rules of a style's typefaces: the company's own font files first (Brand › Design system ›
 * Files), everything else from the box's copies of Google Fonts. `linked` for a page of the app, `inline` for
 * a page the headless browser prints.
 */
export async function styleFontCss(families: string[], how: 'linked' | 'inline', store: DesignAssetStore = defaultDesignAssetStore()): Promise<string> {
  const wanted = [...new Set(families)]
  if (wanted.length === 0) return ''
  const own = (await store.list()).filter((a) => a.kind === 'font' && wanted.includes(a.name))
  const faces = await Promise.all(
    own.map(async (font) => {
      const src = how === 'linked' ? assetUrl(font.id) : await inline(store, font.id)
      return `@font-face{font-family:"${font.name}";src:url(${src}) format("woff2");font-weight:${font.weight};font-style:${font.style};font-display:${how === 'linked' ? 'swap' : 'block'}}`
    }),
  )
  const rest = wanted.filter((family) => !own.some((a) => a.name === family))
  if (rest.length) faces.push(await (how === 'linked' ? brandFontsOf(brandContext()).linkedFontFaceCss(rest) : brandFontsOf(brandContext()).inlineFontFaceCss(rest)))
  return faces.join('\n')
}

async function inline(store: DesignAssetStore, id: string): Promise<string> {
  const file = await store.file(id)
  if (!file) throw new Error(`brand design font ${id} is gone`)
  return `data:${file.mime};base64,${Buffer.from(file.bytes).toString('base64')}`
}

/** The families a style names for headlines, text and code. */
export const styleFamilies = (cssVars: Record<string, string>, tokens = ['--font-display', '--font-sans', '--font-mono']) =>
  tokens.flatMap((t) => (cssVars[t] ? fontFamilies(cssVars[t]!).slice(0, 1) : []))
