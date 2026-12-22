import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-svelte'
import item from '../corpus/items/daisyui-corporate.json'
import Specimen from './Specimen.svelte'

/** Everything in the preview that reaches past its right edge at this width. */
function clippedAt(width: number): string[] {
  const { container } = render(Specimen, {
    props: { cssVars: item.cssVars as unknown as Record<string, string>, brandName: 'Kindred Digital Labs' },
  })
  container.style.width = `${width}px`
  const edge = container.getBoundingClientRect().right
  return [...container.querySelectorAll('.specimen *')]
    .filter((el) => el.getBoundingClientRect().right > edge + 0.5)
    .map((el) => `${el.tagName}.${el.className}`)
}

describe('style preview', () => {
  it.each([280, 325, 480, 640, 1000])('shows every part in full at %ipx', (width) => {
    expect(clippedAt(width)).toEqual([])
  })

  it('keeps the three cards side by side when there is room', () => {
    const { container } = render(Specimen, { props: { cssVars: {} } })
    container.style.width = '1000px'
    const tops = [...container.querySelectorAll('.card')].map((c) => c.getBoundingClientRect().top)
    expect(tops).toHaveLength(3)
    expect(new Set(tops).size).toBe(1)
  })
})
