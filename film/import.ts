import { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output } from 'mediabunny'
import { soundOfFile } from './prepare'

/**
 * A clip on its way into the film library, made ready in the person's own browser: a phone's recording in any
 * format their browser knows becomes an H.264 clip that jumps to any moment quickly, and its sound is taken out
 * next to it. The original stays where it is. Loaded only when someone adds a clip (it is large).
 */
export type ReadyClip = { bytes: Uint8Array; sound: Uint8Array | null }
export type ClipTrouble = 'no_picture' | 'unreadable' | 'no_sound'
export class ClipError extends Error {
  constructor(readonly trouble: ClipTrouble) {
    super(`clip: ${trouble}`)
    this.name = 'ClipError'
  }
}
const LONGEST_SIDE = 1920

export async function readyClip(file: File, progress: (part: number) => void): Promise<ReadyClip> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  const [video, audio] = await Promise.all([input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack()]).catch(() => {
    throw new ClipError('unreadable')
  })
  if (!video) throw new ClipError('no_picture')
  const [wide, high] = [video.displayWidth, video.displayHeight]
  const scale = Math.min(1, LONGEST_SIDE / Math.max(wide, high))
  const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2)
  const target = new BufferTarget()
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target })
  const conversion = await Conversion.init({
    input,
    output,
    video: { codec: 'avc', width: even(wide), height: even(high), fit: 'fill', frameRate: 30, bitrate: 8_000_000, keyFrameInterval: 0.5, forceTranscode: true },
    audio: { discard: true },
  })
  if (!conversion.isValid) throw new ClipError('unreadable')
  conversion.onProgress = progress
  const [sound] = await Promise.all([audio ? soundOfFile(file) : null, conversion.execute()])
  if (audio && !sound) throw new ClipError('no_sound')
  return { bytes: new Uint8Array(target.buffer!), sound }
}
