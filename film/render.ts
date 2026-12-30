import type { Browser } from 'playwright'
import { AudioSample, AudioSampleSource, BufferTarget, EncodedPacket, EncodedVideoPacketSource, Mp4OutputFormat, Output } from 'mediabunny'
import { registerAacEncoder } from '@mediabunny/aac-encoder'
import { openPiece } from '../design/render'
import { unitOf } from '../design/document'
import { encodeFrames, type EncodedFilm } from '../design/video'
import { socialFormat } from '../social/types'
import { RATE, type Stereo } from './sound/dsp'
import { mixFilm, type SoundReport } from './sound/mix'
import { stage } from './stage'
import { beatSeconds, cuesOf, filmSeconds, placeCuts, type Cue } from './timeline'
import { FILM_FPS, type Film, type SoundKit } from './types'

/** A film document as an MP4 every network takes: H.264 from the headless browser, AAC from the sound engine. */

export type RenderedFilm = { video: Uint8Array; seconds: number; cues: Cue[]; sound: SoundReport; mix: Stereo }

export async function renderFilm(input: { film: Film; html: string; kit: SoundKit; browser: Browser }): Promise<RenderedFilm> {
  const { film, browser } = input
  const { width, height } = socialFormat(film.format)
  const size = { width, height }
  const { page } = await openPiece(browser, input.html, size)
  try {
    const cuts = placeCuts(film).map(({ id, start, end, index }) => ({ id, start, end, moves: film.cuts[index]!.moves }))
    const counts = await page.evaluate(stage, { cuts, beat: beatSeconds(film), unit: unitOf(film.format) })
    const cues = cuesOf(film, input.kit, (cut, move) => counts[`${cut}/${film.cuts.find((c) => c.id === cut)!.moves.indexOf(move)}`]!)
    const seconds = filmSeconds(film)
    const { mix, report } = mixFilm(film, input.kit, cues)
    const pictures = await encodeFrames(page, size, Math.round(seconds * FILM_FPS), FILM_FPS, browser)
    return { video: await withSound(pictures, size, mix), seconds, cues, sound: report, mix }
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
  const video = new EncodedVideoPacketSource('avc')
  const audio = new AudioSampleSource({ codec: 'aac', bitrate: 192_000 })
  output.addVideoTrack(video, { frameRate: FILM_FPS })
  output.addAudioTrack(audio)
  await output.start()
  const data = new Float32Array(mix.l.length * 2)
  data.set(mix.l)
  data.set(mix.r, mix.l.length)
  const sample = new AudioSample({ data, format: 'f32-planar', numberOfChannels: 2, sampleRate: RATE, timestamp: 0 })
  const decoderConfig = { codec: film.codec, codedWidth: size.width, codedHeight: size.height, description: film.avcC }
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
