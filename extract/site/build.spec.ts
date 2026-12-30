import { describe, expect, it } from 'vitest'
import type { GuideDecide } from '../../guide/review'
import { buildSiteStyle, leaveOut } from './build'
import { decideRoles, distinctColors } from './decide'
import { measuredSite } from './fixture'

const answers: Record<string, string> = { '#000000': 'main', '#efefef': 'box', '#ffc800': 'accent', 'button-0': 'main', 'box-0': 'tile' }
const decide = (async (kind: { choices: readonly string[] }, questions: { log: Record<string, string> }[]) =>
  questions.map((q) => {
    const choice = answers[q.log.what!] ?? kind.choices.at(-1)!
    return { choice, confidence: 1, distribution: { [choice]: 1 } }
  })) as unknown as GuideDecide

async function read() {
  const measure = measuredSite()
  const roles = await decideRoles(decide, measure, 'u-1')
  return buildSiteStyle({ measure, roles, companyName: 'Hofladen Winter', hasLogo: false, logoName: 'site-logo-1', locale: 'de' })
}

describe('reading a website’s style', () => {
  it('folds near-identical shades together and drops specks', () => {
    const found = distinctColors(measuredSite())
    expect(found.map((c) => c.hex)).toEqual(['#ffffff', '#000000', '#efefef', '#ffc800'])
    expect(found.find((c) => c.hex === '#000000')!.same).toContain('#111111')
  })

  it('keeps the site’s exact colours, typefaces and parts', async () => {
    const { cssVars, design, shape } = await read()
    expect(cssVars).toMatchObject({ '--background': '#ffffff', '--primary': '#000000', '--muted': '#efefef', '--accent': '#ffc800', '--font-display': '"Lora", serif', '--font-sans': '"Inter", sans-serif' })
    expect(design.colors.map((c) => c.id)).toEqual(['background', 'main', 'box', 'accent', 'body', 'accent-pale', 'line'])
    expect(design.colors.find((c) => c.id === 'accent-pale')!.value).toBe('#fff2c2')
    expect(design.parts.map((p) => p.id)).toEqual(['logo', 'pill', 'tile', 'tile-accent', 'marker'])
    expect(design.layouts.map((l) => l.id)).toEqual(['statement', 'two-points', 'question'])
    expect(shape).toEqual({ corners: [999, 32], inside: 24, between: 12, iconStroke: 1.6 })
  })

  it('leaves a colour out together with the parts painted in it, never what every piece needs', async () => {
    const style = leaveOut(await read(), ['accent', 'main', 'logo'])
    expect(style.design.colors.map((c) => c.id)).toEqual(['background', 'main', 'box', 'body', 'accent-pale', 'line'])
    expect(style.design.parts.map((p) => p.id)).toEqual(['logo', 'pill', 'tile'])
    expect(style.design.layouts.map((l) => l.id)).toEqual(['statement', 'question'])
    expect(style.design.css).not.toContain('--ds-accent)')
  })

  it('draws a logo in one colour in the letters’ colour, and leaves one in several colours alone', async () => {
    const logoOf = async (second: string) => {
      const measure = measuredSite()
      measure.logo = { height: 25, png: null, snippet: { html: '<div class="s0">{{> icon-0}}</div>', icons: [`<span><svg fill="#031323" viewBox="0 0 9 9"><path fill="${second}" d="M0 0h9v9z"></path></svg></span>`], rules: ['color:#533afd'], slots: [], colors: [] } }
      const roles = await decideRoles(decide, measure, 'u-1')
      return buildSiteStyle({ measure, roles, companyName: 'Hofladen Winter', hasLogo: false, logoName: 'site-logo-1', locale: 'de' }).design.parts.find((p) => p.id === 'logo')!.html
    }
    expect(await logoOf('#061b31')).not.toMatch(/#[0-9a-f]{6}/)
    expect(await logoOf('#ff5500')).toContain('fill="#ff5500"')
  })
})
