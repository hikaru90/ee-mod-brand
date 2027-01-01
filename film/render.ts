import type { Browser, Page } from 'playwright'
import { AudioSample, AudioSampleSource, BufferTarget, EncodedPacket, EncodedVideoPacketSource, Mp4OutputFormat, Output } from 'mediabunny'
import { registerAacEncoder } from '@mediabunny/aac-encoder'
import { openPiece, type PieceFiles } from '../design/render'
import { escapeText } from '../design/expand'
import { unitOf } from '../design/document'
import { encodeFrames, WORKING_CODECS, type EncodedFilm } from '../design/video'
import { socialFormat } from '../social/types'
import { RATE, type Stereo } from './sound/dsp'
import { mixFilm, type Mixed, type SoundOf, type SoundReport } from './sound/mix'
import { showMoment, stage } from './stage'
import { countIn, cuesOf, filmSeconds, placeCuts, stageInput, type Cue } from './timeline'
import { FILM_FPS, type Film, type SoundKit } from './types'

/** A film document as an MP4 every network takes: H.264 from the headless browser, AAC from the sound engine. */

export type RenderedFilm = { video: Uint8Array; seconds: number; cues: Cue[]; sound: SoundReport; mix: Stereo }
export type FilmPage = { film: Film; html: string; files: PieceFiles; browser: Browser }

const sizeOf = (film: Film) => ({ width: socialFormat(film.format).width, height: socialFormat(film.format).height })
const show = (page: Page, ms: number) => page.evaluate(showMoment, ms)

/** The film's page with its moves on it, and how many things each of them moves. */
export async function openFilm(input: FilmPage): Promise<{ page: Page; counts: Record<string, number> }> {
  const { page } = await openPiece(input.browser, input.html, sizeOf(input.film), input.files)
  return { page, counts: await page.evaluate(stage, stageInput(input.film, unitOf(input.film.format))) }
}

export async function renderFilm(input: FilmPage & { kit: SoundKit; soundOf: SoundOf; progress?: (part: number) => void }): Promise<RenderedFilm> {
  const { film, browser } = input
  const size = sizeOf(film)
  const { page, counts } = await openFilm(input)
  try {
    const seconds = filmSeconds(film)
    const cues = cuesOf(film, input.kit, countIn(film, counts))
    const frames = Math.round(seconds * FILM_FPS)
    const pictures = await encodeFrames(page, size, frames, FILM_FPS, browser, show, (n) => input.progress?.(n / frames))
    const { mix, report } = await mixFilm(film, input.kit, cues, input.soundOf)
    return { video: await withSound(pictures, size, mix), seconds, cues, sound: report, mix }
  } finally {
    await page.close()
  }
}

export type SketchCut = { cut: string; video: Uint8Array; first: Uint8Array; last: Uint8Array }
export type Sketch = { video: Uint8Array; cuts: SketchCut[]; /** False: this server's browser has no H.264, and the videos are VP9. */ h264: boolean; mixed: Mixed }

/** The rough film for whoever makes the finished one: whole and cut by cut, each cut with its first and last picture. */
export async function sketchFilm(input: FilmPage & { kit: SoundKit; soundOf: SoundOf }): Promise<Sketch> {
  const { film, browser } = input
  const size = sizeOf(film)
  const { page, counts } = await openFilm(input)
  try {
    const places = placeCuts(film).map((c) => ({ id: c.id, from: Math.round(c.start * FILM_FPS), to: Math.round(c.end * FILM_FPS) }))
    const pictures = await encodeFrames(page, size, places.at(-1)!.to, FILM_FPS, browser, show, undefined, { codecs: WORKING_CODECS, starts: places.map((c) => c.from) })
    const mixed = await mixFilm(film, input.kit, cuesOf(film, input.kit, countIn(film, counts)), input.soundOf)
    const still = async (frame: number) => {
      await show(page, (frame * 1000) / FILM_FPS)
      return new Uint8Array(await page.screenshot({ type: 'jpeg', quality: 92, clip: { x: 0, y: 0, ...size } }))
    }
    const heard = (from: number, to: number): Stereo => {
      const [a, b] = [from, to].map((frame) => Math.round((frame / FILM_FPS) * RATE))
      return { l: mixed.mix.l.slice(a, b), r: mixed.mix.r.slice(a, b) }
    }
    const cuts: SketchCut[] = []
    for (const { id, from, to } of places) {
      cuts.push({ cut: id, video: await withSound({ ...pictures, frames: pictures.frames.slice(from, to) }, size, heard(from, to)), first: await still(from), last: await still(to - 1) })
    }
    return { video: await withSound(pictures, size, mixed.mix), cuts, h264: pictures.codec.startsWith('avc1'), mixed }
  } finally {
    await page.close()
  }
}

/** Moments of a film side by side, each with its time and cut, for whoever can't watch it. */
export async function filmSheet(input: FilmPage, moments: { at: number; label: string }[]): Promise<{ sheet: Uint8Array; counts: Record<string, number>; unplayable: string[] }> {
  const size = sizeOf(input.film)
  const { page, counts } = await openFilm(input)
  try {
    const shots: { src: string; label: string }[] = []
    for (const m of moments) {
      await show(page, m.at * 1000)
      const shot = await page.screenshot({ type: 'jpeg', quality: 80, clip: { x: 0, y: 0, ...size } })
      shots.push({ src: `data:image/jpeg;base64,${shot.toString('base64')}`, label: m.label })
    }
    const unplayable = await page.evaluate(() => [...document.querySelectorAll('video')].filter((v) => v.error).map((v) => v.getAttribute('src') ?? ''))
    const across = Math.min(shots.length, size.height > size.width * 1.5 ? 6 : 4)
    const width = 1200
    const cell = Math.floor((width - 12 * (across + 1)) / across)
    const rows = Math.ceil(shots.length / across)
    const height = 12 + rows * (Math.round((cell * size.height) / size.width) + 34)
    const { page: table } = await openPiece(
      input.browser,
      `<!doctype html><meta charset="utf-8"><style>*{margin:0;box-sizing:border-box}body{background:#fff;padding:12px;display:grid;grid-template-columns:repeat(${across},${cell}px);gap:12px;font:500 14px/22px sans-serif;color:#111}img{display:block;width:100%;outline:1px solid #ccc}</style>${shots.map((s) => `<div><img src="${s.src}">${escapeText(s.label)}</div>`).join('')}`,
      { width, height },
    )
    try {
      return { sheet: new Uint8Array(await table.screenshot({ type: 'jpeg', quality: 82 })), counts, unplayable: [...new Set(unplayable)] }
    } finally {
      await table.close()
    }
  } finally {
    await page.close()
  }
}

let aac = false
async function withSound(film: EncodedFilm, size: { width: number; height: number }, mix: Stereo): Promise<Uint8Array> {
  if (!aac) {
    registerAacEncoder()
    aac = true
  }
  const target = new BufferTarget()
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target })
  const h264 = film.codec.startsWith('avc1')
  const video = new EncodedVideoPacketSource(h264 ? 'avc' : 'vp9')
  const audio = new AudioSampleSource({ codec: 'aac', bitrate: 192_000 })
  output.addVideoTrack(video, { frameRate: FILM_FPS })
  output.addAudioTrack(audio)
  await output.start()
  const data = new Float32Array(mix.l.length * 2)
  data.set(mix.l)
  data.set(mix.r, mix.l.length)
  const sample = new AudioSample({ data, format: 'f32-planar', numberOfChannels: 2, sampleRate: RATE, timestamp: 0 })
  const decoderConfig = { codec: film.codec, codedWidth: size.width, codedHeight: size.height, ...(h264 ? { description: film.avcC } : {}) }
  await Promise.all([
    audio.add(sample).then(() => audio.close()),
    (async () => {
      for (const [i, f] of film.frames.entries()) await video.add(new EncodedPacket(f.data, f.key ? 'key' : 'delta', i / FILM_FPS, 1 / FILM_FPS), i === 0 ? { decoderConfig } : undefined)
      video.close()
    })(),
  ])
  sample.close()
  await output.finalize()
  return new Uint8Array(target.buffer!)
}
