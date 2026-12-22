import { describe, expect, it } from 'vitest'
import { page } from 'vitest/browser'
import { render } from 'vitest-browser-svelte'
import StylePage from './+page.svelte'

const style = { name: 'Our look', cssVars: { '--primary': '#c8102e', '--background': '#fff', '--font-sans': '"Inter", sans-serif' }, darkCssVars: { '--primary': '#ff6075' } }
const draft = { id: 'd1', name: 'New look', updatedAt: '2026-12-22T10:00:00.000Z', colors: ['#f00'] }
const show = (data: Record<string, unknown>) =>
  render(StylePage, { props: { data: { style: null, fontCss: '', canEdit: true, drafts: [], ...data } } as never })

describe('Brand › Style', () => {
  it('shows the style, says the app keeps its look, and offers to adapt it or get a new one', async () => {
    show({ style, drafts: [draft] })
    await expect.element(page.getByTestId('style-name')).toHaveTextContent('Our look')
    await expect.element(page.getByText('The app itself keeps its look.')).toBeVisible()
    await expect.element(page.getByText('Inter', { exact: true })).toBeVisible()
    await expect.element(page.getByTestId('style-adapt')).toBeEnabled()
    await expect.element(page.getByRole('link', { name: 'Get a new one' })).toHaveAttribute('href', '/brand/extract')
    await expect.element(page.getByRole('link', { name: 'Continue' })).toHaveAttribute('href', '/brand/editor/d1')
  })

  it('offers no gallery: without a style, an admin gets one from the website or guide', async () => {
    show({})
    await expect.element(page.getByRole('link', { name: 'Get your style' })).toHaveAttribute('href', '/brand/extract')
  })

  it('a member looks only', async () => {
    show({ style, canEdit: false })
    await expect.element(page.getByTestId('brand-style')).toBeVisible()
    expect(page.getByTestId('style-adapt').elements()).toHaveLength(0)
    expect(page.getByRole('link', { name: 'Get a new one' }).elements()).toHaveLength(0)
  })
})
