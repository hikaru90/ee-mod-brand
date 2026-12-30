import type { KitSound } from '../types'
import { db, RATE, room, stereo } from './dsp'
import { play } from './recipes'

/** One sound of the kit by itself, about as loud as it is in a finished film. `step`: which note of a climbing sound. */
export function hearSound(context: AudioContext, sound: KitSound, step = 0): void {
  const one = sound.climb && sound.notes.length ? { ...sound, notes: [sound.notes[step % sound.notes.length]!] } : sound
  const struck = play({ sound: one, seed: step + 1 })
  const out = stereo(struck.length + RATE)
  const send = stereo(out.l.length)
  const gain = db(sound.db + 8)
  for (let i = 0; i < struck.length; i++) {
    out.l[i] = out.r[i] = struck[i]! * gain
    send.l[i] = send.r[i] = struck[i]! * gain * sound.room
  }
  const space = room(send)
  for (let i = 0; i < out.l.length; i++) {
    out.l[i] = Math.max(-0.98, Math.min(0.98, out.l[i]! + space.l[i]! * 0.9))
    out.r[i] = Math.max(-0.98, Math.min(0.98, out.r[i]! + space.r[i]! * 0.9))
  }
  const buffer = context.createBuffer(2, out.l.length, RATE)
  buffer.copyToChannel(out.l as Float32Array<ArrayBuffer>, 0)
  buffer.copyToChannel(out.r as Float32Array<ArrayBuffer>, 1)
  const source = context.createBufferSource()
  source.buffer = buffer
  source.connect(context.destination)
  source.start()
}
