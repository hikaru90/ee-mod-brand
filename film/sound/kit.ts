import type { Locale } from 'eigen-sdk/official'
import { say } from '../../said'
import type { SoundKit } from '../types'

/** The sound kit a company has before it chooses its own: quiet things on a desk, one job each, all in one key. */
export const BASE_KIT: SoundKit = {
  sounds: [
    { id: 'arrive', name: 'Arrive', use: 'Something lands in its place', recipe: 'mallet', notes: [-10, -5, -1], climb: true, bright: 0.35, room: 0.3, db: -11, seconds: 1.2 },
    { id: 'settle', name: 'Settle', use: 'Something large comes to rest', recipe: 'thud', notes: [], climb: false, bright: 0.3, room: 0.15, db: -8 },
    { id: 'line', name: 'Line', use: 'A line is drawn from one thing to another', recipe: 'tick', notes: [], climb: false, bright: 0.3, room: 0.25, db: -5 },
    { id: 'marker', name: 'Marker', use: 'Crossing out, underlining, marking', recipe: 'swipe', notes: [], climb: false, bright: 0.45, room: 0.12, db: -6 },
    { id: 'key', name: 'Key', use: 'Words being typed', recipe: 'key', notes: [], climb: false, bright: 0.4, room: 0.1, db: -15 },
    { id: 'breath', name: 'Breath', use: 'Leads into the next picture', recipe: 'rise', notes: [], climb: false, bright: 0.35, room: 0.2, db: -18, seconds: 0.9 },
    { id: 'done', name: 'Done', use: 'The point: once per film', recipe: 'mallet', notes: [-5, -1, 2, 7], climb: false, bright: 0.45, room: 0.4, db: -10, seconds: 2.2 },
  ],
  moves: { rise: 'settle', pop: 'arrive', draw: 'line', wipe: 'marker', type: 'key' },
  cut: null,
  logo: 'done',
}

const NAMES = {
  arrive: ['brand_sound_arrive', 'brand_sound_arrive_use'],
  settle: ['brand_sound_settle', 'brand_sound_settle_use'],
  line: ['brand_sound_line', 'brand_sound_line_use'],
  marker: ['brand_sound_marker', 'brand_sound_marker_use'],
  key: ['brand_sound_key', 'brand_sound_key_use'],
  breath: ['brand_sound_breath', 'brand_sound_breath_use'],
  done: ['brand_sound_done', 'brand_sound_done_use'],
} as const
/** The base kit with its names in someone's language; once a company changes it, the names are its own. */
export const baseKitIn = (locale: Locale): SoundKit => ({
  ...BASE_KIT,
  sounds: BASE_KIT.sounds.map((sound) => {
    const [name, use] = NAMES[sound.id as keyof typeof NAMES]
    return { ...sound, name: say({ key: name }, locale), use: say({ key: use }, locale) }
  }),
})
