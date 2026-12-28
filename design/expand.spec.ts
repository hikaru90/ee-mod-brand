import { describe, expect, it } from 'vitest'
import { baseDesign } from './base'
import { assertDrawable, emailSection, emailStart, escapeText, expandHtml, layoutHtml } from './expand'
import { testDesign } from './fixture'

const design = testDesign()

describe('putting a piece together', () => {
  it('escapes words and keeps their line breaks', () => {
    expect(escapeText('<b>"a" & b</b>\nnext')).toBe('&lt;b&gt;&quot;a&quot; &amp; b&lt;/b&gt;<br>next')
  })

  it('fills a layout and marks every part it uses', () => {
    const html = layoutHtml(design, 'canvas', 'question', { headline: 'Who <types>?', button: 'Go' })
    expect(html).toContain('Who &lt;types&gt;?')
    expect(html).toContain('<div data-ds="badge" class="badge">')
    expect(html).toContain('<span data-ds="pill" class="pill">Go</span>')
  })

  it('takes fixed words for a part, and its sample when nothing is said', () => {
    expect(expandHtml(design, 'canvas', '{{> pill text="Now"}}')).toContain('>Now<')
    expect(expandHtml(design, 'canvas', '{{> pill}}')).toContain('>Look<')
  })

  it('refuses what it does not know: a part, a layout, a text without a place', () => {
    expect(() => expandHtml(design, 'canvas', '{{> nope}}')).toThrow('nope')
    expect(() => expandHtml(design, 'canvas', '{{> pill colour="x"}}')).toThrow('colour')
    expect(() => layoutHtml(design, 'canvas', 'nope', {})).toThrow('nope')
    expect(() => layoutHtml(design, 'canvas', 'question', { stray: 'x' })).toThrow('stray')
  })

  it('refuses parts that contain each other', () => {
    const loop = testDesign({ parts: [{ id: 'badge', name: 'Badge', channel: 'canvas', html: '<div>{{> badge}}</div>' }], layouts: [] })
    expect(() => assertDrawable(loop)).toThrow()
  })

  it('the plain design system every company starts with can be drawn, in both languages', () => {
    for (const locale of ['en', 'de'] as const) expect(() => assertDrawable(baseDesign({ companyName: 'Example', hasLogo: false, locale }))).not.toThrow()
  })
})

describe('emails for the email studio', () => {
  it('a part is finished section HTML without our own marks', () => {
    expect(emailSection(design, design.parts.find((p) => p.id === 'mail-title')!)).toBe('<table><tbody><tr><td>Hello</td></tr></tbody></table>')
  })

  it('a layout is the list of sections a new email starts with, in its words', () => {
    const start = emailStart(design, design.layouts.find((l) => l.id === 'news')!)
    expect(start.map((s) => [s.part, s.name])).toEqual([['mail-logo', 'Logo'], ['mail-title', 'Title']])
    expect(start[1]!.html).toContain('News for you')
  })

  it('an email layout made of anything but parts is refused before it is saved', () => {
    const loose = testDesign({ layouts: [{ id: 'news', name: 'News', channel: 'email', html: '<p>Loose</p>{{> mail-logo}}' }] })
    expect(() => assertDrawable(loose)).toThrow('News')
  })
})
