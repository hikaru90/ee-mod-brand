import { describe, expect, it } from 'vitest'
import { testDesign } from './fixture'
import { colorCode, drawn, fontNameOf, layoutCanvas, layoutEmail, wordsFor, type DesignView } from './view'

const view: DesignView = { setId: 's', name: 'Ours', own: true, cssVars: { '--primary': '#c8102e', '--font-sans': '"Inter", sans-serif' }, design: testDesign(), fontCss: '', assets: { mark: '/api/brand/design/assets/1' } }

describe('a design system as a page draws it', () => {
  it('draws a layout and an email with the pictures of this box, and lets nothing else in', () => {
    expect(layoutCanvas(view, view.design.layouts[0]!, 'portrait')).toContain('Who?')
    const mail = layoutEmail(view, view.design.layouts[1]!)
    expect(mail).toContain('src="/api/brand/design/assets/1"')
    expect(mail).toContain("default-src 'none'")
  })

  it('says in words why something cannot be drawn', () => {
    const out = drawn(() => layoutCanvas(view, { ...view.design.layouts[0]!, id: 'gone' }, 'portrait'), 'en')
    expect(out.html).toBeNull()
    expect(out.problem).toContain('gone')
  })

  it('shows colours and fonts as people know them', () => {
    expect(colorCode(view, 'var(--primary)')).toBe('#c8102e')
    expect(colorCode(view, 'linear-gradient(red, blue)')).toBeNull()
    expect(fontNameOf(view, 'display')).toBe('Inter')
    expect(wordsFor(view.design, 0)).toBe('Who?')
  })
})
