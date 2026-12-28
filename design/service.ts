import type { Locale } from 'eigen-sdk/official'
import type { Browser } from 'playwright'
import { brandDesignRule } from '../decision-kinds'
import type { GuideDecide } from '../guide/review'
import type { MaterialLogo } from '../material/document'
import { SOCIAL_FORMATS, socialFormat, type SocialFormatId } from '../social/types'
import type { BrandStore, BrandVisualSet } from '../store'
import { said, say } from '../said'
import { assetUrl, type DesignAssetStore } from './assets'
import { baseDesign } from './base'
import { checkLook, checkWords, lookRules, wordRules, type Finding } from './check'
import { canvasDocument, designFamilies, withAssets, type AssetUrl } from './document'
import { expandHtml, layoutHtml, partHtml } from './expand'
import type { MeasureInput, PieceFacts } from './measure'
import { COMPANY_LOGO, DesignError, type Design } from './types'
import type { DesignView } from './view'

/**
 * The design system at work: which one holds, a piece made from it (a layout with its texts, or free HTML
 * built from its parts), drawn and checked. The page, the tools and the social posts all go through here.
 */

/** One picture of a post: a layout with its texts, or HTML put together from the parts. */
export type Slide = { layout: string; slots: Record<string, string> } | { html: string }

export type DesignDeps = {
  sets: Pick<BrandStore, 'findActiveVisualSet' | 'getVisualSet'>
  assets: DesignAssetStore
  logo: () => Promise<MaterialLogo | null>
  companyName: () => Promise<string>
  fontCss: (families: string[], how: 'linked' | 'inline') => Promise<string>
  /** The decision model on the words. */
  decide: GuideDecide
  withBrowser: <T>(run: (browser: Browser) => Promise<T>) => Promise<T>
  draw: (html: string, size: { width: number; height: number }, input: MeasureInput, browser: Browser) => Promise<{ png: Uint8Array; facts: PieceFacts }>
  film: (html: string, size: { width: number; height: number }, seconds: number, browser: Browser) => Promise<Uint8Array>
}

export type Current = {
  set: BrandVisualSet
  design: Design
  /** false: derived from the style's colours and fonts, nobody wrote one yet. */
  own: boolean
}

export type CheckResult = {
  /** Nothing breaks a rule. */
  ok: boolean
  problems: { slide: number; rule: string; text: string }[]
  /** false with `words_note`: the decision model did not answer, so the rules about words are unchecked. */
  words_checked: boolean
  words_note?: string
  /** What only looking can tell. */
  look_yourself: string[]
}

const PNG = 'image/png'
const dataUrl = (file: { mime: string; bytes: Uint8Array }) => `data:${file.mime};base64,${Buffer.from(file.bytes).toString('base64')}`

export function createDesignService(deps: DesignDeps) {
  /** A set's design system: its own, else the one its colours and fonts give. */
  async function designOf(set: BrandVisualSet, locale: Locale): Promise<Current> {
    if (set.design) return { set, design: set.design, own: true }
    const [companyName, logo] = await Promise.all([deps.companyName(), deps.logo()])
    return { set, design: baseDesign({ companyName: companyName || set.name, hasLogo: logo !== null, locale }), own: false }
  }

  async function current(locale: Locale, setId?: string): Promise<Current | null> {
    const set = setId === undefined ? await deps.sets.findActiveVisualSet() : await deps.sets.getVisualSet(setId)
    if (!set && setId !== undefined) throw new DesignError('not_found', said('brand_visual_set_missing'))
    return set ? designOf(set, locale) : null
  }

  async function required(locale: Locale, setId?: string): Promise<Current> {
    const found = await current(locale, setId)
    if (!found) throw new DesignError('not_found', said('brand_ds_none'))
    return found
  }

  /** Where each named picture is: addresses of this box for a page, data for the headless browser. */
  async function assetMap(how: 'linked' | 'inline'): Promise<Map<string, string>> {
    const urls = new Map<string, string>()
    const logo = await deps.logo()
    if (logo) urls.set(COMPANY_LOGO, dataUrl(logo))
    for (const a of await deps.assets.list()) {
      if (a.kind === 'font') continue
      if (how === 'linked') urls.set(a.name, assetUrl(a.id))
      else {
        const file = await deps.assets.file(a.id)
        if (file) urls.set(a.name, dataUrl(file))
      }
    }
    return urls
  }
  async function assetUrls(how: 'linked' | 'inline'): Promise<AssetUrl> {
    const urls = await assetMap(how)
    return (name) => urls.get(name) ?? null
  }

  /** One named logo or picture with its bytes; null when there is none. */
  async function picture(name: string): Promise<{ mime: string; bytes: Uint8Array } | null> {
    if (name === COMPANY_LOGO) return deps.logo()
    const asset = (await deps.assets.list()).find((a) => a.kind !== 'font' && a.name === name)
    return asset ? deps.assets.file(asset.id) : null
  }

  /** What a page needs to draw it itself: nothing but data and addresses on this box. */
  async function view(at: Current): Promise<DesignView> {
    const [fontCss, assets] = await Promise.all([deps.fontCss(designFamilies(at.set), 'linked'), assetMap('linked')])
    return { setId: at.set.id, name: at.set.name, own: at.own, cssVars: at.set.cssVars, design: at.design, fontCss, assets: Object.fromEntries(assets) }
  }

  const slideHtml = (design: Design, slide: Slide) => ('html' in slide ? expandHtml(design, 'canvas', slide.html) : layoutHtml(design, 'canvas', slide.layout, slide.slots))

  async function documents(at: Current, slides: Slide[], format: SocialFormatId, motion: boolean, how: 'linked' | 'inline'): Promise<string[]> {
    const [fontCss, assets] = await Promise.all([deps.fontCss(designFamilies(at.set), how), assetUrls(how)])
    return slides.map((slide) => canvasDocument({ design: at.design, style: at.set, html: slideHtml(at.design, slide), format, fontCss, assets, motion }))
  }

  /** Colours anyone may use first: two of the same value, one of them restricted, read as the free one. */
  async function measureInput(at: Current): Promise<MeasureInput> {
    const assets = await assetUrls('inline')
    return {
      colors: [...at.design.colors].sort((a, b) => Number(!!a.only || !!a.max) - Number(!!b.only || !!b.max)).map((c) => ({ id: c.id, value: c.value })),
      families: designFamilies(at.set),
      ownColorParts: at.design.parts.filter((p) => p.ownColors && p.channel === 'canvas' && p.slots.length === 0).map((p) => ({ id: p.id, html: withAssets(partHtml(at.design, p), assets) })),
    }
  }

  async function words(at: Current, facts: PieceFacts[], userId: string, locale: Locale): Promise<{ findings: { slide: number; finding: Finding }[]; note: string | null }> {
    const rules = wordRules(at.design)
    const pieces = facts.map((f, slide) => ({ slide, words: f.words })).filter((p) => p.words.trim())
    if (rules.length === 0 || pieces.length === 0) return { findings: [], note: null }
    // One question per rule about the whole post: a carousel says its one thing over several pictures.
    const state = `# The words on the post\n${pieces.map((p) => (pieces.length > 1 ? `## Picture ${p.slide + 1}\n${p.words}` : p.words)).join('\n\n')}`
    try {
      const picks = await deps.decide(
        brandDesignRule,
        rules.map((r) => ({ state, question: `# The rule (${r.kind === 'do' ? 'always' : 'never'})\n${r.text}`, log: { rule: r.id } })),
        userId,
      )
      return { findings: checkWords(rules, picks.map((p) => p.choice as 'follows' | 'breaks' | 'cannot_tell')).map((finding) => ({ slide: pieces[0]!.slide, finding })), note: null }
    } catch (err) {
      console.error('[brand] the words of a post could not be checked', err)
      return { findings: [], note: say(said('brand_ds_words_unchecked'), locale) }
    }
  }

  async function drawAll(input: { locale: Locale; userId: string; setId?: string; slides: Slide[]; format: SocialFormatId; motion?: boolean }) {
    const at = await required(input.locale, input.setId)
    const size = { width: socialFormat(input.format).width, height: socialFormat(input.format).height }
    if (input.motion && input.slides.length > 1) throw new DesignError('invalid', said('brand_ds_motion_single'))
    const [still, moving, measureFor] = await Promise.all([
      documents(at, input.slides, input.format, false, 'inline'),
      input.motion ? documents(at, input.slides, input.format, true, 'inline') : Promise.resolve([]),
      measureInput(at),
    ])
    const out = await deps.withBrowser(async (browser) => {
      const pieces = []
      for (const html of still) pieces.push(await deps.draw(html, size, measureFor, browser))
      const video = moving[0] ? await deps.film(moving[0], size, at.design.motionSeconds, browser) : null
      return { pieces, video }
    })
    const unit = input.format === 'landscape' ? 0.62 : 1
    const spoken = await words(at, out.pieces.map((p) => p.facts), input.userId, input.locale)
    const problems = [
      ...out.pieces.flatMap((p, slide) => checkLook(at.design, measureFor.families, p.facts, unit).map((finding) => ({ slide, finding }))),
      ...spoken.findings,
    ].map(({ slide, finding }) => ({ slide: slide + 1, rule: finding.rule, text: say(finding.text, input.locale) }))
    const check: CheckResult = {
      ok: problems.length === 0,
      problems,
      words_checked: spoken.note === null,
      ...(spoken.note ? { words_note: spoken.note } : {}),
      look_yourself: lookRules(at.design).map((r) => (r.kind === 'dont' ? say(said('brand_ds_never', { rule: r.text }), input.locale) : r.text)),
    }
    return { at, pictures: out.pieces.map((p) => ({ mime: PNG, bytes: p.png })), video: out.video, check }
  }

  return { current, required, designOf, assetUrls, picture, view, documents, drawAll, formats: SOCIAL_FORMATS }
}
export type DesignService = ReturnType<typeof createDesignService>
