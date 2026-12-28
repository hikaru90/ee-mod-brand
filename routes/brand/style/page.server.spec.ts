import { beforeEach, describe, expect, it, vi } from 'vitest'
import { bindTestPageActions, bindTestPageHost } from 'eigen-sdk/official/test-kernel'

bindTestPageHost()
bindTestPageActions()

const { current, list, admin } = vi.hoisted(() => ({ current: vi.fn(), list: vi.fn(), admin: vi.fn() }))
vi.mock('../../../store', () => ({ defaultBrandStore: () => ({ listVisualSets: list }) }))
vi.mock('../../../auth', () => ({ isAdmin: admin }))
vi.mock('../../../server/design', () => ({ liveDesign: () => ({ current, view: async (at: { set: { name: string } }) => ({ name: at.set.name }) }) }))
vi.mock('eigen-sdk/official', async (original) => ({ ...(await original<object>()), readerLocale: async () => 'en' }))

import { load } from './+page.server'

const run = (user: { id: string } | null) => load({ parent: async () => ({}), locals: { user } } as unknown as Parameters<typeof load>[0])
const set = (id: string, status: string) => ({ id, status, name: `Style ${id}`, cssVars: { '--primary': '#f00', '--background': '#fff' }, updatedAt: '2026-12-22T10:00:00.000Z' })
const listed = (id: string) => ({ id, name: `Style ${id}`, updatedAt: '2026-12-22T10:00:00.000Z', colors: ['#f00', '#fff'] })

describe('/brand/style load', () => {
  beforeEach(() => {
    current.mockReset().mockResolvedValue({ set: set('a', 'active') })
    list.mockReset().mockResolvedValue([set('d', 'draft'), set('a', 'active'), set('r', 'retired')])
    admin.mockReset().mockResolvedValue(true)
  })

  it('sends signed-out visitors to /login', async () => {
    await expect(run(null)).rejects.toMatchObject({ status: 302, location: '/login' })
  })

  it('an admin sees the design system in use, the drafts and the earlier versions', async () => {
    await expect(run({ id: 'u1' })).resolves.toEqual({ view: { name: 'Style a' }, canEdit: true, drafts: [listed('d')], earlier: [listed('r')] })
  })

  it('a member sees it but no drafts, and none yet is a normal state', async () => {
    admin.mockResolvedValue(false)
    current.mockResolvedValue(null)
    await expect(run({ id: 'u2' })).resolves.toEqual({ view: null, canEdit: false, drafts: [], earlier: [] })
    expect(list).not.toHaveBeenCalled()
  })
})
