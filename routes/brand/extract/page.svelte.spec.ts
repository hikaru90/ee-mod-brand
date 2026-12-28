import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import { page } from 'vitest/browser'
import ExtractPage from './+page.svelte'

const SENTENCE = 'The AI’s three suggestions couldn’t be used, so there is nothing to choose from yet. Try again.'
const session = { id: 's-1', source: 'url' as const, url: 'https://hofladen-winter.de', title: 'Hofladen Winter', status: 'active' }

/** A session that was opened but whose first proposals failed: only the capture round exists. */
function openSession() {
  const initial = { session, guide: null, screenshotB64: '', latestRound: { round: 0, screenshotB64: '', candidates: [], verdict: null }, judged: null }
  render(ExtractPage, { data: { initial } } as never)
}

afterEach(() => vi.unstubAllGlobals())

describe('brand extract page: a round without one usable look (wish 286e604f)', () => {
  it('says so in a plain sentence and lets the person ask again in the same session', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      Response.json(
        { message: SENTENCE, code: 'extract_candidates_invalid', error: SENTENCE, agent: { attempted: 'Extracting a brand style', cause: 'seeds.imageryDirection' } },
        { status: 502 },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    openSession()
    const again = page.getByRole('button', { name: 'Suggest again' })
    await again.click()
    await expect.element(page.getByText(SENTENCE)).toBeVisible()
    await expect.element(again).toBeEnabled()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe('/api/brand/extract/propose')
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ sessionId: 's-1' })
  })
})
