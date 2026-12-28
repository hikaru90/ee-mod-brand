/**
 * Puts encoded H.264 frames into an MP4 file (one video track, all frames in one chunk, the index first so a
 * network can start reading it). Frames come in order with a fixed length each; no sound.
 */

export type Mp4Frame = { data: Uint8Array; key: boolean }

const text = (s: string) => [...s].map((c) => c.charCodeAt(0))
const u16 = (n: number) => [(n >>> 8) & 255, n & 255]
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
const zeros = (n: number) => new Array<number>(n).fill(0)
const box = (type: string, ...parts: number[][]): number[] => {
  const body = parts.flat()
  return [...u32(body.length + 8), ...text(type), ...body]
}
const full = (type: string, flags: number, ...parts: number[][]) => box(type, u32(flags), ...parts)
const MATRIX = [u32(0x10000), zeros(12), u32(0x10000), zeros(12), u32(0x40000000)].flat()

export function mp4(input: { width: number; height: number; fps: number; /** The encoder's avcC record. */ avcC: Uint8Array; frames: Mp4Frame[] }): Uint8Array {
  const { width, height, fps, frames } = input
  if (frames.length === 0 || !frames[0]!.key) throw new Error('an MP4 starts with a key frame')
  const timescale = fps * 512
  const duration = frames.length * 512

  const ftyp = box('ftyp', text('isom'), u32(512), text('isomiso2avc1mp41'))
  const moov = (offset: number) => {
    const avc1 = box('avc1', zeros(6), u16(1), zeros(16), u16(width), u16(height), u32(0x480000), u32(0x480000), u32(0), u16(1), zeros(32), u16(24), [0xff, 0xff], box('avcC', [...input.avcC]))
    const stbl = box(
      'stbl',
      full('stsd', 0, u32(1), avc1),
      full('stts', 0, u32(1), u32(frames.length), u32(512)),
      full('stss', 0, u32(frames.filter((f) => f.key).length), frames.flatMap((f, i) => (f.key ? u32(i + 1) : []))),
      full('stsc', 0, u32(1), u32(1), u32(frames.length), u32(1)),
      full('stsz', 0, u32(0), u32(frames.length), frames.flatMap((f) => u32(f.data.byteLength))),
      full('stco', 0, u32(1), u32(offset)),
    )
    const dinf = box('dinf', full('dref', 0, u32(1), full('url ', 1)))
    const minf = box('minf', full('vmhd', 1, zeros(8)), dinf, stbl)
    const mdia = box('mdia', full('mdhd', 0, u32(0), u32(0), u32(timescale), u32(duration), u16(0x55c4), u16(0)), full('hdlr', 0, u32(0), text('vide'), zeros(12), text('Video'), [0]), minf)
    const tkhd = full('tkhd', 3, u32(0), u32(0), u32(1), u32(0), u32(duration), zeros(8), u16(0), u16(0), u16(0), u16(0), MATRIX, u32(width * 65536), u32(height * 65536))
    const mvhd = full('mvhd', 0, u32(0), u32(0), u32(timescale), u32(duration), u32(0x10000), u16(0x0100), zeros(10), MATRIX, zeros(24), u32(2))
    return box('moov', mvhd, box('trak', tkhd, mdia))
  }
  const head = ftyp.length + moov(0).length
  const size = frames.reduce((n, f) => n + f.data.byteLength, 0)
  const start = [...ftyp, ...moov(head + 8), ...u32(size + 8), ...text('mdat')]
  const out = new Uint8Array(start.length + size)
  out.set(start)
  let at = start.length
  for (const f of frames) {
    out.set(f.data, at)
    at += f.data.byteLength
  }
  return out
}
