import { z } from 'zod'
import { slideSchema } from '../design/slides'
import { designIdSchema } from '../design/types'
import { socialFormatSchema } from '../social/types'

/**
 * A film (Brand › Video) is a document, never a recording: cuts made from the design system's layouts, the
 * moves of their parts, and the sound. Everything is counted in beats of one tempo, so picture and sound
 * share a clock and a cut that gets longer takes its moves and their sounds along. The same document with
 * the same design system and the same engine gives the same film.
 *
 * Client-safe: no server import.
 */

export const FILM_FPS = 30
/** Goes up whenever the same document would look or sound different; a finished film names the one it was made with. */
export const FILM_ENGINE = 1
export const FILM_MAX_SECONDS = 90

const beats = z.number().min(0).max(400)
const level = z.number().min(-60).max(12)

/** The recipes the engine can play. Each is written in code from numbers: nothing to license, the same every time. */
export const SOUND_RECIPES = ['tick', 'key', 'thud', 'swipe', 'mallet', 'chord', 'rise', 'glass'] as const
export type SoundRecipe = (typeof SOUND_RECIPES)[number]

/** One sound of the company's sound kit: a name with one job, like a colour of the design system. */
export const kitSoundSchema = z
  .object({
    id: designIdSchema,
    name: z.string().trim().min(1).max(80),
    use: z.string().trim().max(300).default(''),
    recipe: z.enum(SOUND_RECIPES),
    /** Semitones from A4 (440 Hz) for pitched recipes. */
    notes: z.array(z.number().int().min(-48).max(36)).max(6).default([]),
    /** Things that arrive one after the other step through `notes` instead of playing them together. */
    climb: z.boolean().default(false),
    /** Seconds it takes (a swipe, a rise). */
    seconds: z.number().min(0.02).max(6).optional(),
    /** 0 dull … 1 bright. */
    bright: z.number().min(0).max(1).default(0.5),
    /** How much room is around it. */
    room: z.number().min(0).max(1).default(0.2),
    db: level.default(-12),
  })
  .strict()
export type KitSound = z.infer<typeof kitSoundSchema>

export const MOVE_KINDS = ['rise', 'pop', 'fade', 'draw', 'wipe', 'type'] as const
export type MoveKind = (typeof MOVE_KINDS)[number]

export const soundKitSchema = z
  .object({
    sounds: z.array(kitSoundSchema).min(1).max(40),
    /** The sound a move makes unless the film says otherwise. */
    moves: z.partialRecord(z.enum(MOVE_KINDS), designIdSchema),
    /** The sound of a cut to the next picture. */
    cut: designIdSchema.nullable().default(null),
    /** The company's closing sound. */
    logo: designIdSchema.nullable().default(null),
  })
  .strict()
export type SoundKit = z.infer<typeof soundKitSchema>

export const moveSchema = z
  .object({
    /** The part that moves (its id in the design system), or a CSS class inside the picture (".l2"). */
    target: z.string().regex(/^(\.[a-zA-Z][\w-]*|[a-z][a-z0-9-]*)$/),
    /** Which one, when the picture has several; left out: all of them, one after the other (`stagger`). */
    nth: z.number().int().min(1).max(40).optional(),
    kind: z.enum(MOVE_KINDS),
    /** Beats after the cut. */
    at: beats,
    for: z.number().min(0.05).max(64).default(0.5),
    stagger: beats.default(0),
    /** Another sound of the kit, or null for none. */
    sound: designIdSchema.nullable().optional(),
    db: level.default(0),
  })
  .strict()
export type Move = z.infer<typeof moveSchema>

export const cutSchema = z
  .object({ id: designIdSchema, beats: z.number().min(0.25).max(128), slide: slideSchema, moves: z.array(moveSchema).max(60).default([]), /** false: no sound on this cut. */ sound: z.boolean().default(true) })
  .strict()
export type Cut = z.infer<typeof cutSchema>

/** A bed played from numbers: chords held for `beats` each. A piece of music from a file comes with the asset library. */
export const bedSchema = z
  .object({
    chords: z.array(z.object({ beats: z.number().min(0.5).max(64), notes: z.array(z.number().int().min(-48).max(24)).min(1).max(6) }).strict()).min(1).max(64),
    /** Eighths the mallets play inside each bar (0 = the first). */
    pattern: z.array(z.number().int().min(0).max(7)).max(8).default([0, 3, 6]),
    db: level.default(-20),
  })
  .strict()

export const filmSchema = z
  .object({
    version: z.literal(1),
    name: z.string().trim().min(1).max(120),
    format: socialFormatSchema,
    bpm: z.number().min(40).max(200),
    /** Everything that varies (a key is never struck twice the same way) comes from this number. */
    seed: z.number().int().min(0).max(2 ** 31 - 1),
    cuts: z.array(cutSchema).min(1).max(60),
    bed: bedSchema.nullable().default(null),
    /** Sounds placed by hand, in beats from the start of the film. */
    cues: z.array(z.object({ sound: designIdSchema, at: beats, db: level.default(0) }).strict()).max(200).default([]),
    /** Loudness the finished film is brought to; the networks turn louder films down. */
    lufs: z.number().min(-30).max(-9).default(-14),
  })
  .strict()
export type Film = z.infer<typeof filmSchema>
export type FilmInput = z.input<typeof filmSchema>
