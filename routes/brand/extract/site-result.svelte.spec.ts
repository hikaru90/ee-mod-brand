import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import { page } from 'vitest/browser'
import { buildSiteStyle } from '../../../extract/site/build'
import { measuredSite } from '../../../extract/site/fixture'
import SiteResult from './site-result.svelte'
import ExtractPage from './+page.svelte'

const measure = measuredSite()
const found = buildSiteStyle({
  measure,
  roles: { colors: [], main: '#000000', accent: '#ffc800', box: '#efefef', support: [], mainButton: measure.buttons[0]!, secondButton: null, tile: measure.boxes[0]!, notice: null, highlight: null },
  companyName: 'Hofladen Winter', hasLogo: false, logoName: 'site-logo-1', locale: 'en',
})

describe('the style read from a website', () => {
  it('shows what was found; what is left out goes with everything painted in it, and comes back', async () => {
    const ontake = vi.fn()
    render(SiteResult, { found, fontCss: '', missingFonts: ['Lora'], suggestedName: 'hofladen-winter.de', busy: false, ontake, onagain: vi.fn() })
    await expect.element(page.getByText('#ffc800')).toBeVisible()
    await expect.element(page.getByText(/no files for Lora/)).toBeVisible()
    await page.getByRole('button', { name: 'Leave out Accent', exact: true }).click()
    await expect.element(page.getByText('#ffc800')).not.toBeInTheDocument()
    await expect.element(page.getByText('Behind the words that count')).not.toBeInTheDocument()
    await page.getByRole('button', { name: 'Take this style' }).click()
    expect(ontake).toHaveBeenCalledWith('hofladen-winter.de', ['accent'])
    await page.getByRole('button', { name: 'Put Accent back' }).click()
    await expect.element(page.getByText('#ffc800')).toBeVisible()
  })

  it('the page names it after the website', async () => {
    const session = { id: 's-1', source: 'url' as const, url: 'https://www.hofladen-winter.de', title: 'Hofladen Winter', status: 'active' }
    render(ExtractPage, { data: { initial: { session, site: { found, fontCss: '', missingFonts: [] }, guide: null, screenshotB64: '', latestRound: null, judged: null } } } as never)
    await expect.element(page.getByLabelText('Name of the style')).toHaveValue('hofladen-winter.de')
  })
})
