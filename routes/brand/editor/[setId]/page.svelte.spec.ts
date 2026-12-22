import { afterEach, describe, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import { render } from 'vitest-browser-svelte'
import item from '../../../../corpus/items/daisyui-corporate.json'
import EditorPage from './+page.svelte'

const set = {
  id: '7a000000-0000-4000-8000-00000000000a',
  status: 'draft',
  name: 'Our look',
  seeds: item.seeds,
  cssVars: item.cssVars,
  darkCssVars: item.darkCssVars,
  pins: {},
}
const open = () => render(EditorPage, { props: { data: { set, fontCss: '' } } as never })

afterEach(() => vi.unstubAllGlobals())

describe('the style editor', () => {
  it('opens a draft with its basics and single values, and offers to use it', async () => {
    open()
    await expect.element(page.getByLabelText('Name of the style')).toHaveValue('Our look')
    await expect.element(page.getByLabelText('Corner radius').first()).toHaveValue(item.seeds.radiusBase)
    await expect.element(page.getByTestId('style-use')).toBeEnabled()
  })

  it('saves a changed basic and shows what the server made of it', async () => {
    const calls: Array<{ path: string; body: unknown }> = []
    vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
      calls.push({ path, body: JSON.parse(String(init.body)) })
      return new Response(JSON.stringify({ ...set, seeds: { ...item.seeds, radiusBase: '1rem' } }))
    })
    open()
    await page.getByLabelText('Corner radius').first().fill('2rem')
    await page.getByRole('button', { name: 'Apply', exact: true }).click()
    await expect.element(page.getByLabelText('Corner radius').first()).toHaveValue('1rem')
    expect(calls).toMatchObject([{ path: `/api/brand/visual-sets/${set.id}/update`, body: { seedsPatch: { radiusBase: '2rem' } } }])
  })
})
