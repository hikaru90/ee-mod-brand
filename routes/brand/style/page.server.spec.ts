import { beforeEach, describe, expect, it, vi } from 'vitest'
import { bindTestPageActions, bindTestPageHost } from 'eigen-sdk/official/test-kernel'

bindTestPageHost()
bindTestPageActions()

const { active, list, admin } = vi.hoisted(() => ({ active: vi.fn(), list: vi.fn(), admin: vi.fn() }))
vi.mock('../../../store', () => ({ defaultBrandStore: () => ({ findActiveVisualSet: active, listVisualSets: list }) }))
vi.mock('../../../auth', () => ({ isAdmin: admin }))
vi.mock('../../../server/preview-fonts', () => ({ previewFontCss: async (set: unknown) => (set ? 'fonts' : '') }))

import { load } from './+page.server'

const run = (user: { id: string } | null) => load({ parent: async () => ({}), locals: { user } } as unknown as Parameters<typeof load>[0])
const set = (id: string, status: string) => ({
  id,
  status,
  name: `Style ${id}`,
  cssVars: { '--primary': '#f00', '--background': '#fff' },
  darkCssVars: null,
  updatedAt: '2026-12-22T10:00:00.000Z',
})

describe('/brand/style load', () => {
  beforeEach(() => {
    active.mockReset().mockResolvedValue(set('a', 'active'))
    list.mockReset().mockResolvedValue([set('d', 'draft'), set('a', 'active'), set('r', 'retired')])
    admin.mockReset().mockResolvedValue(true)
  })

  it('sends signed-out visitors to /login', async () => {
    await expect(run(null)).rejects.toMatchObject({ status: 302, location: '/login' })
  })

  it('an admin sees the style in use, its fonts and the drafts', async () => {
    await expect(run({ id: 'u1' })).resolves.toEqual({
      style: { name: 'Style a', cssVars: { '--primary': '#f00', '--background': '#fff' }, darkCssVars: null },
      fontCss: 'fonts',
      canEdit: true,
      drafts: [{ id: 'd', name: 'Style d', updatedAt: '2026-12-22T10:00:00.000Z', colors: ['#f00', '#fff'] }],
    })
  })

  it('a member sees the style but no drafts, and no style is a normal state', async () => {
    admin.mockResolvedValue(false)
    active.mockResolvedValue(null)
    await expect(run({ id: 'u2' })).resolves.toEqual({ style: null, fontCss: '', canEdit: false, drafts: [] })
    expect(list).not.toHaveBeenCalled()
  })
})
