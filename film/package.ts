import { zipSync } from 'fflate'
import { FILM_FPS, type Film } from './types'
import type { Mixed } from './sound/mix'
import { writeWav } from './sound/wav'
import { placeCuts, takesOf } from './timeline'

/** What an editor takes to polish a rough cut elsewhere: the cut list, the sounds with their times, every sound track by itself, the film's document. */

const pad = (n: number) => String(n).padStart(2, '0')
/** 00:00:04:24, at the film's 30 pictures a second. */
export function timecode(seconds: number): string {
  const frames = Math.round(seconds * FILM_FPS)
  const s = Math.floor(frames / FILM_FPS)
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}:${pad(frames % FILM_FPS)}`
}
/** A cell a spreadsheet never takes for a formula. */
const cell = (v: string | number) => {
  const text = typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v)
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}
const csv = (rows: (string | number)[][]) => new TextEncoder().encode(`\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`)

export function cutList(film: Film): { cut: string; start: string; end: string; seconds: number; shows: string; clip_from: string; moves: string }[] {
  return placeCuts(film).map(({ id, start, end, index }) => {
    const { slide, moves } = film.cuts[index]!
    const words = 'layout' in slide ? Object.values(slide.slots).filter(Boolean).join(' / ') : ''
    const shows = 'note' in slide ? `STILL TO MAKE: ${slide.note}` : 'file' in slide ? slide.file : 'layout' in slide ? `${slide.layout}: ${words}` : 'own layout'
    return { cut: id, start: timecode(start), end: timecode(end), seconds: Number((end - start).toFixed(3)), shows, clip_from: 'file' in slide ? timecode(slide.from) : '', moves: moves.map((m) => `${m.target} ${m.kind} @${m.at}`).join('; ') }
  })
}

export function filmPackage(film: Film, mixed: Mixed): Uint8Array {
  const cuts = cutList(film)
  const rows = <T extends Record<string, string | number>>(list: T[], keys: (keyof T & string)[]) => csv([keys, ...list.map((r) => keys.map((k) => r[k]!))])
  return zipSync(
    {
      'cut-list.csv': rows(cuts, ['cut', 'start', 'end', 'seconds', 'shows', 'clip_from', 'moves']),
      'sounds.csv': rows(mixed.report.cues.map((c) => ({ at: timecode(c.at), seconds: Number(c.at.toFixed(3)), sound: c.sound, from: c.from })), ['at', 'seconds', 'sound', 'from']),
      'recordings.csv': rows(takesOf(film).map((t) => ({ at: timecode(t.at), track: t.group, file: t.file, from: timecode(t.from), seconds: Number(t.seconds.toFixed(3)) })), ['at', 'track', 'file', 'from', 'seconds']),
      'sound/all.wav': writeWav(mixed.mix),
      'sound/voice.wav': writeWav(mixed.stems.voice),
      'sound/effects.wav': writeWav(mixed.stems.effects),
      'sound/music.wav': writeWav(mixed.stems.music),
      'film.json': new TextEncoder().encode(JSON.stringify(film, null, 2)),
    },
    { level: 6 },
  )
}
