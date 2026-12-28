import { describe, expect, it } from 'vitest'
import { page } from 'vitest/browser'
import { render } from 'vitest-browser-svelte'
import { testDesign } from '../../../design/fixture'
import type { DesignView } from '../../../design/view'
import StylePage from './+page.svelte'

const view: DesignView = { setId: 'a', name: 'Our look', own: true, cssVars: { '--primary': '#c8102e', '--background': '#fff', '--font-sans': '"Inter", sans-serif' }, design: testDesign(), fontCss: '', assets: {} }
const draft = { id: 'd1', name: 'New look', updatedAt: '2026-12-22T10:00:00.000Z', colors: ['#f00'] }
const show = (data: Record<string, unknown>) => render(StylePage, { props: { data: { view: null, canEdit: true, drafts: [], earlier: [], ...data } } as never })

describe('Brand › Design system', () => {
  it('shows colours, type, posts, email and rules, and opens a draft', async () => {
    show({ view, drafts: [draft] })
    await expect.element(page.getByTestId('design-colors').getByText('Signal')).toBeVisible()
    await expect.element(page.getByTestId('design-type')).toHaveTextContent('Inter')
    await expect.element(page.getByTestId('design-posts').getByRole('link')).toHaveAttribute('href', '/brand/social?layout=question')
    await expect.element(page.getByTestId('design-email').getByTitle('News')).toBeVisible()
    await expect.element(page.getByTestId('design-rules')).toHaveTextContent('Bars on the left')
    await expect.element(page.getByTestId('style-adapt')).toBeEnabled()
    await expect.element(page.getByTestId('style-drafts').getByRole('link')).toHaveAttribute('href', '/brand/editor/d1')
  })

  it('without one, an admin starts plain or gets a style from the website', async () => {
    show({})
    await expect.element(page.getByTestId('style-empty').getByRole('button')).toBeEnabled()
    await expect.element(page.getByTestId('style-empty').getByRole('link')).toHaveAttribute('href', '/brand/extract')
  })

  it('a member looks only', async () => {
    show({ view, canEdit: false })
    await expect.element(page.getByTestId('design-colors')).toBeVisible()
    expect(page.getByTestId('style-adapt').elements()).toHaveLength(0)
  })
})
