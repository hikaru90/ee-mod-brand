import type { Browser, Page } from 'playwright'
import { said } from '../said'
import { mp4 } from './mp4'
import { openPiece, type RenderSize } from './render'
import { DesignError } from './types'

/**
 * A moving piece as an MP4: its movement is stepped frame by frame in the headless browser, and the same
 * browser encodes the frames as H.264, which every network takes. A server whose browser has no H.264 (the
 * arm64 build) says so; there is no second format the networks would refuse anyway.
 */

const FPS = 30
const CODECS = ['avc1.640028', 'avc1.4d0028', 'avc1.640032', 'avc1.42e028']
const BITRATE = 8_000_000
/** For a working copy only: every build of the browser writes it, no network takes it. */
export const WORKING_CODECS = [...CODECS, 'vp09.00.40.08']

export type EncodedFilm = { codec: string; avcC: Uint8Array; frames: { data: Uint8Array; key: boolean }[] }

export async function videoPiece(html: string, size: RenderSize, seconds: number, browser: Browser): Promise<Uint8Array> {
  const { page } = await openPiece(browser, html, size)
  try {
    const moving = await page.evaluate(() => {
      const all = document.getAnimations()
      for (const a of all) a.pause()
      return all.length
    })
    if (moving === 0) throw new DesignError('invalid', said('brand_ds_nothing_moves'))
    const film = await encodeFrames(page, size, Math.round(seconds * FPS), FPS, browser)
    return mp4({ ...size, fps: FPS, avcC: film.avcC, frames: film.frames })
  } finally {
    await page.close()
  }
}

/** Sets every movement on the page to one moment. */
const everyMovement = (page: Page, ms: number) =>
  page.evaluate((at) => {
    for (const a of document.getAnimations()) a.currentTime = at
  }, ms)

/** Steps an open page through `count` frames and encodes them. */
export async function encodeFrames(
  page: Page,
  size: RenderSize,
  count: number,
  fps: number,
  browser: Browser,
  show: (page: Page, ms: number) => Promise<unknown> = everyMovement,
  drawn: (frames: number) => void = () => {},
  /** `starts`: frames a piece of the film may be cut out from. */
  how: { codecs?: string[]; starts?: number[] } = {},
): Promise<EncodedFilm> {
  const { page: encoder } = await openPiece(browser, '<!doctype html><title>encoder</title>', { width: 64, height: 64 })
  try {
    const codec = await encoder.evaluate(
      async ({ codecs, width, height, bitrate, fps }) => {
        for (const codec of codecs) {
          const config = { codec, width, height, bitrate, framerate: fps, ...(codec.startsWith('avc1') ? { avc: { format: 'avc' as const } } : {}) }
          if (typeof VideoEncoder !== 'undefined' && (await VideoEncoder.isConfigSupported(config).catch(() => null))?.supported) return codec
        }
        return null
      },
      { codecs: how.codecs ?? CODECS, ...size, bitrate: BITRATE, fps },
    )
    if (!codec) throw new DesignError('unavailable', said('brand_ds_no_video'))
    await encoder.evaluate(
      ({ codec, width, height, bitrate, fps }) => {
        const state = { chunks: [] as { data: string; key: boolean }[], avcC: '', error: '' }
        const b64 = (bytes: Uint8Array) => {
          let s = ''
          for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
          return btoa(s)
        }
        const enc = new VideoEncoder({
          output: (chunk, meta) => {
            const bytes = new Uint8Array(chunk.byteLength)
            chunk.copyTo(bytes)
            state.chunks.push({ data: b64(bytes), key: chunk.type === 'key' })
            const d = meta?.decoderConfig?.description
            if (d && !state.avcC) state.avcC = b64(new Uint8Array(d instanceof ArrayBuffer ? d : (d as ArrayBufferView).buffer))
          },
          error: (e) => {
            state.error = e.message
          },
        })
        enc.configure({ codec, width, height, bitrate, framerate: fps, ...(codec.startsWith('avc1') ? { avc: { format: 'avc' } } : {}), latencyMode: 'quality' })
        ;(window as unknown as { film: unknown }).film = { enc, state }
      },
      { codec, ...size, bitrate: BITRATE, fps },
    )

    for (let i = 0; i < count; i++) {
      await show(page, (i * 1000) / fps)
      const shot = await page.screenshot({ type: 'jpeg', quality: 95, clip: { x: 0, y: 0, ...size } })
      await encoder.evaluate(
        async ({ data, i, fps, key }) => {
          const { enc, state } = (window as unknown as { film: { enc: VideoEncoder; state: { error: string } } }).film
          if (state.error) throw new Error(state.error)
          const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
          const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }))
          const frame = new VideoFrame(bitmap, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) })
          enc.encode(frame, { keyFrame: key })
          frame.close()
          bitmap.close()
        },
        { data: shot.toString('base64'), i, fps, key: i % (fps * 2) === 0 || (how.starts?.includes(i) ?? false) },
      )
      drawn(i + 1)
    }
    const film = await encoder.evaluate(async () => {
      const { enc, state } = (window as unknown as { film: { enc: VideoEncoder; state: { chunks: { data: string; key: boolean }[]; avcC: string; error: string } } }).film
      await enc.flush()
      if (state.error) throw new Error(state.error)
      return state
    })
    const bytes = (b64: string) => new Uint8Array(Buffer.from(b64, 'base64'))
    return { codec, avcC: bytes(film.avcC), frames: film.chunks.map((c) => ({ data: bytes(c.data), key: c.key })) }
  } finally {
    await encoder.close()
  }
}
