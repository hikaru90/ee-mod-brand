import { describe, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import { render } from 'vitest-browser-svelte'
import type { DesignApi } from '../../../design/design-api'
import { testDesign } from '../../../design/fixture'
import type { DesignView } from '../../../design/view'
import SocialDesignDialog from './social-design-dialog.svelte'

const view: DesignView = { setId: 'a', name: 'Our look', own: true, cssVars: { '--background': '#fff', '--font-sans': '"Inter", sans-serif' }, design: testDesign(), fontCss: '', assets: {} }

function show(over: Record<string, unknown> = {}) {
  const post = vi.fn(async () => ({ id: 'p1' }))
  const onSaved = vi.fn()
  render(SocialDesignDialog, { view, api: { post } as unknown as DesignApi, onSaved, onClose: vi.fn(), ...over } as never)
  return { post, onSaved }
}

describe('a post from a layout', () => {
  it('sends the texts as written, once it has a title', async () => {
    const { post, onSaved } = show({ layout: 'question' })
    const make = page.getByTestId('social-design-dialog').getByRole('button', { name: 'Make the post' })
    await expect.element(make).toBeDisabled()
    await page.getByLabelText('Headline').fill('Who types this?')
    await page.getByLabelText('Title', { exact: true }).fill('Typing')
    await make.click()
    expect(post).toHaveBeenCalledWith({ title: 'Typing', networks: ['instagram', 'linkedin'], format: 'portrait', motion: false, slides: [{ layout: 'question', slots: { headline: 'Who types this?', button: 'Look' } }] })
    expect(onSaved).toHaveBeenCalledWith({ id: 'p1' })
  })
})
