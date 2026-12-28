import { describe, expect, it, vi } from 'vitest'
import { bindTestPageActions, bindTestPageHost } from 'eigen-sdk/official/test-kernel'

// The SDK's page host and page actions (the core's in the app): the one error shape.
bindTestPageActions()

const { execute } = vi.hoisted(() => ({ execute: vi.fn() }))
vi.mock('../../../../auth', () => ({
  requireAdmin: async (user: unknown) => user,
}))
vi.mock('../../../../server/design', () => ({ liveDesign: () => ({ required: async () => ({}), view: async () => ({ fontCss: 'fonts' }) }) }))
vi.mock('../../../../design/assets', () => ({ defaultDesignAssetStore: () => ({ list: async () => [] }) }))
vi.mock('eigen-sdk/official', async (original) => ({ ...(await original<object>()), readerLocale: async () => 'en' }))
bindTestPageHost({ run: (tool, input, call) => execute(tool, input, call) })

import { load } from './+page.server'

type LoadEvent = Parameters<typeof load>[0]
const run = (setId: string) =>
  load({ locals: { user: { id: 'owner-1' } }, params: { setId } } as unknown as LoadEvent)

describe('/brand/editor/[setId] load', () => {
  it('a malformed id is a plain 404, never the raw validator text', async () => {
    await expect(run('x')).rejects.toMatchObject({
      status: 404,
      body: { message: 'Visual set not found' },
    })
    expect(execute).not.toHaveBeenCalled()
  })

  it('an unknown set is a 404', async () => {
    execute.mockResolvedValueOnce(null)
    await expect(run('0b8f3c1e-8f5e-4c1a-9a3c-2f8d6a1b7c4d')).rejects.toMatchObject({ status: 404 })
  })

  it('a draft opens with its fonts; the style in use is adapted from its own page', async () => {
    const draft = { id: 's1', status: 'draft', cssVars: {} }
    execute.mockResolvedValueOnce(draft)
    await expect(run('0b8f3c1e-8f5e-4c1a-9a3c-2f8d6a1b7c4d')).resolves.toEqual({ set: draft, view: { fontCss: 'fonts' }, files: [], fontCss: 'fonts' })
    execute.mockResolvedValueOnce({ ...draft, status: 'active' })
    await expect(run('0b8f3c1e-8f5e-4c1a-9a3c-2f8d6a1b7c4d')).rejects.toMatchObject({ status: 302, location: '/brand/style' })
  })
})
