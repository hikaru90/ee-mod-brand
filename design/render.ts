import { chromium, type Browser, type Page } from 'playwright'
import { requireBrowserExecutable, type BrowserProbe } from 'eigen-sdk/official/browser'
import { BrowserUnavailableError } from 'eigen-sdk/official/browser-errors'
import { said } from '../said'
import { measure, type MeasureInput, type PieceFacts } from './measure'
import { DesignError } from './types'

/**
 * A designed piece through the server's headless browser: its picture, and what is on it (measure.ts) for the
 * check. The page is served from an address that exists nowhere, so it is a secure page of its own (the video
 * encoder needs one), and everything it asks for beyond its own data is refused and named.
 */

const TIMEOUT_MS = 30_000
const ORIGIN = 'https://design.invalid/'

export type RenderSize = { width: number; height: number }
export type DrawnPiece = { png: Uint8Array; facts: PieceFacts }

async function executable(probe?: BrowserProbe): Promise<string> {
  try {
    return await requireBrowserExecutable(probe)
  } catch (err) {
    if (err instanceof BrowserUnavailableError) throw new DesignError('unavailable', said('brand_ds_no_browser'), { cause: err })
    throw err
  }
}

/**
 * The same page must give the same picture. Without these the browser's drawing thread races the screenshot
 * while something scales, and now and then a few pixels differ from one run to the next.
 */
export const SAME_EVERY_TIME = ['--disable-threaded-animation', '--run-all-compositor-stages-before-draw', '--disable-checker-imaging']

export async function withBrowser<T>(run: (browser: Browser) => Promise<T>, probe?: BrowserProbe): Promise<T> {
  const browser = await chromium.launch({ headless: true, executablePath: await executable(probe), args: SAME_EVERY_TIME })
  try {
    return await run(browser)
  } finally {
    await browser.close()
  }
}

/** Files a page may ask for besides itself, by path (`/clip/anna`); a clip is read in pieces, as a player does. */
export type PieceFiles = Map<string, { mime: string; bytes: Uint8Array }>

function piecesOf(file: { mime: string; bytes: Uint8Array }, range: string | undefined) {
  const total = file.bytes.byteLength
  const asked = /^bytes=(\d+)-(\d*)$/.exec(range ?? '')
  const from = asked ? Number(asked[1]) : 0
  const to = Math.min(total - 1, asked?.[2] ? Number(asked[2]) : total - 1)
  return {
    status: asked ? 206 : 200,
    headers: { 'content-type': file.mime, 'accept-ranges': 'bytes', ...(asked ? { 'content-range': `bytes ${from}-${to}/${total}` } : {}) },
    body: Buffer.from(file.bytes.buffer, file.bytes.byteOffset + from, to - from + 1),
  }
}

/** Opens a page that can load nothing but itself and the files handed in; `refused` fills with what else it asked for. */
export async function openPiece(browser: Browser, html: string, size: RenderSize, files: PieceFiles = new Map()): Promise<{ page: Page; refused: string[] }> {
  const page = await browser.newPage({ viewport: size, deviceScaleFactor: 1 })
  const refused: string[] = []
  page.on('console', (msg) => {
    // The page's own policy refuses a foreign file before it becomes a request; the browser names it here.
    if (msg.type() === 'error' && msg.text().includes('Content Security Policy')) refused.push(msg.text().slice(0, 200))
  })
  await page.route('**/*', async (route) => {
    const url = route.request().url()
    if (url === ORIGIN) await route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
    else if (url.startsWith(ORIGIN) && files.has(url.slice(ORIGIN.length - 1))) await route.fulfill(piecesOf(files.get(url.slice(ORIGIN.length - 1))!, route.request().headers()['range']))
    else {
      refused.push(url.slice(0, 200))
      await route.abort()
    }
  })
  await page.goto(ORIGIN, { waitUntil: 'load', timeout: TIMEOUT_MS })
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  return { page, refused }
}

export async function drawPiece(html: string, size: RenderSize, input: MeasureInput, browser: Browser): Promise<DrawnPiece> {
  const { page, refused } = await openPiece(browser, html, size)
  try {
    const facts = await page.evaluate(measure, input)
    const png = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, ...size } })
    return { png: new Uint8Array(png), facts: { ...facts, refused } }
  } finally {
    await page.close()
  }
}
