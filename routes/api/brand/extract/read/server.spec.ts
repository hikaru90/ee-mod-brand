import { beforeEach, describe, expect, it, vi } from 'vitest'
import { bindTestPageHost, bindTestPageActions } from 'eigen-sdk/official/test-kernel'

// The SDK's page host and page actions (the core's in the app): the one error shape.
bindTestPageHost()
bindTestPageActions()

const { executeMock, requireAdminMock } = vi.hoisted(() => ({
  executeMock: vi.fn(),
  requireAdminMock: vi.fn(),
}))

vi.mock('../../../../../auth', () => ({ requireAdmin: requireAdminMock }))
vi.mock('../handler', () => ({
  executeBrandExtractTool: executeMock,
  parseJsonBody: async (reader: { request: Request }) => reader.request.json(),
}))

const { POST } = await import('./+server')

describe('POST /api/brand/extract/read', () => {
  beforeEach(() => {
    executeMock.mockReset()
    requireAdminMock.mockReset()
  })

  it('delegates to brand.extract_read', async () => {
    const user = { id: 'owner-1' }
    requireAdminMock.mockResolvedValueOnce(user)
    executeMock.mockResolvedValueOnce(new Response('{}'))
    const input = { sessionId: '0b8f8d9e-6a1e-4b3e-9c2f-1a2b3c4d5e6f' }
    await POST({ locals: { user }, request: { json: async () => input } } as never)
    expect(executeMock).toHaveBeenCalledWith('brand.extract_read', input, user)
  })
})
