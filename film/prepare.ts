import { RATE } from './sound/dsp'
import { writeWav } from './sound/wav'

/**
 * A recording's sound as the film library keeps it. The browser reads it, whatever it is in (MP3, AAC, WAV, the
 * sound of a clip): the person's own browser for a file they pick, the server's for one an assistant sends.
 * `decodeSound` runs inside a page, so it uses nothing from outside itself.
 */
export async function decodeSound(input: { data: ArrayBuffer | string; rate: number }): Promise<{ l: string; r: string } | null> {
  const bytes = typeof input.data === 'string' ? Uint8Array.from(atob(input.data), (c) => c.charCodeAt(0)).buffer : input.data
  const audio = await new OfflineAudioContext(2, 1, input.rate).decodeAudioData(bytes).catch(() => null)
  if (!audio) return null
  const text = (channel: Float32Array) => {
    const raw = new Uint8Array(channel.buffer, channel.byteOffset, channel.byteLength)
    let s = ''
    for (let i = 0; i < raw.length; i += 0x8000) s += String.fromCharCode(...raw.subarray(i, i + 0x8000))
    return btoa(s)
  }
  return { l: text(audio.getChannelData(0)), r: text(audio.getChannelData(Math.min(1, audio.numberOfChannels - 1))) }
}

/** The same in the person's own browser, without the way through text. */
export async function soundOfFile(file: Blob): Promise<Uint8Array | null> {
  const audio = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(await file.arrayBuffer()).catch(() => null)
  return audio ? writeWav({ l: audio.getChannelData(0), r: audio.getChannelData(Math.min(1, audio.numberOfChannels - 1)) }) : null
}
