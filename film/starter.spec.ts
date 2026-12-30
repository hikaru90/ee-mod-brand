import { describe, expect, it } from 'vitest'
import { testDesign } from '../design/fixture'
import { movesFor } from './starter'

describe('what moves until someone decides', () => {
  const design = testDesign()
  const html = (body: string) => ({ ...design, css: `${design.css} .mark { background: linear-gradient(transparent 50%, gold 50%) } .tag { display: inline-flex; background: gold }`, parts: [...design.parts, { ...design.parts[0]!, id: 'mark', required: false, html: '<span class="mark">{{text}}</span>' }, { ...design.parts[0]!, id: 'tag', required: false, html: '<span class="tag">{{text}}</span>' }], layouts: [{ ...design.layouts[0]!, id: 'own', html: body }] })

  it('the first words come to rest, a marker is drawn along its words, everything else arrives', () => {
    const moves = movesFor(html('<p class="t-title">x {{> mark text="y"}}</p>{{> tag text="z"}}'), 'own')
    expect(moves.map((m) => [m.target, m.kind, m.at])).toEqual([['.t-title', 'rise', 0], ['mark', 'wipe', 1], ['tag', 'pop', 2]])
  })

  it('a layout nobody has moves nothing', () => expect(movesFor(design, 'nobody')).toEqual([]))
})
