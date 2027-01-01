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
/** The longest clip or piece of music a film file may be. */
export const FILM_FILE_MAX_SECONDS = 600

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

export const MOVE_KINDS = ['rise', 'pop', 'fade', 'draw', 'wipe', 'type', 'leave', 'track'] as const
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

/** One stop of a free movement: where (0 = its start, 1 = its end) and how far from its place, in pixels on a 1080 wide canvas. */
export const trackFrameSchema = z
  .object({
    at: z.number().min(0).max(1),
    x: z.number().min(-4000).max(4000).default(0),
    y: z.number().min(-4000).max(4000).default(0),
    scale: z.number().min(0).max(20).default(1),
    rotate: z.number().min(-3600).max(3600).default(0),
    opacity: z.number().min(0).max(1).default(1),
  })
  .strict()

const moveFields = z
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
    /** Only for `track`: the stops of a movement no other kind covers. */
    frames: z.array(trackFrameSchema).min(2).max(24).optional(),
  })
  .strict()
export const moveSchema = moveFields.refine((m) => (m.kind === 'track') === (m.frames !== undefined), { message: 'a track needs its frames, and only a track has them', path: ['frames'] })
export type Move = z.infer<typeof moveSchema>

/** What a cut shows: a layout or HTML of the design system, a clip or picture of the film library, or a card that says what is still to be shot. */
const filePictureSchema = z
  .object({
    /** The clip or picture, by its name in the film library. */
    file: designIdSchema,
    /** Seconds into the clip. */
    from: z.number().min(0).max(FILM_FILE_MAX_SECONDS).default(0),
    /** The clip's own sound (a voice); null = silent. */
    db: level.nullable().default(0),
    fit: z.enum(['cover', 'contain']).default('cover'),
    /** A slow push over the whole cut. */
    drift: z.enum(['none', 'in', 'out']).default('none'),
    /** Something of the design system on top of it. */
    over: slideSchema.optional(),
  })
  .strict()
export const NOTE_MAX = 400
export const pictureSchema = z.union([...slideSchema.options, filePictureSchema, z.object({ note: z.string().trim().min(1).max(NOTE_MAX) }).strict()])
export type Picture = z.infer<typeof pictureSchema>
export type FilePicture = z.infer<typeof filePictureSchema>

export const SCENE_MAX = 600
export const cutSchema = z
  .object({
    id: designIdSchema,
    beats: z.number().min(0.25).max(128),
    slide: pictureSchema,
    /** What the finished film shows here, for the video model (film/brief.ts). Empty: the cut stays as designed. A grey card says it itself. */
    scene: z.string().max(SCENE_MAX).default(''),
    moves: z.array(moveSchema).max(60).default([]),
    /** false: no sound on this cut. */
    sound: z.boolean().default(true),
  })
  .strict()
export type Cut = z.infer<typeof cutSchema>

/** A stretch of a music file. */
export const musicSchema = z
  .object({
    file: designIdSchema,
    /** Seconds into the file. */
    from: z.number().min(0).max(FILM_FILE_MAX_SECONDS).default(0),
    /** Beats into the film. */
    at: beats.default(0),
    /** How many beats it plays; left out: to the end. */
    beats: z.number().min(0.25).max(400).optional(),
    db: level.default(-6),
    fadeIn: z.number().min(0).max(20).default(0.05),
    fadeOut: z.number().min(0).max(20).default(1),
  })
  .strict()
export type Music = z.infer<typeof musicSchema>

/** A bed played from numbers: chords held for `beats` each. */
export const bedSchema = z
  .object({
    chords: z.array(z.object({ beats: z.number().min(0.5).max(64), notes: z.array(z.number().int().min(-48).max(24)).min(1).max(6) }).strict()).min(1).max(64),
    /** Eighths the mallets play inside each bar (0 = the first). */
    pattern: z.array(z.number().int().min(0).max(7)).max(8).default([0, 3, 6]),
    db: level.default(-20),
  })
  .strict()

export const cueSchema = z.object({ sound: designIdSchema, at: beats, db: level.default(0) }).strict()

export const filmSchema = z
  .object({
    version: z.literal(1),
    name: z.string().trim().min(1).max(120),
    /** Light, colours, camera, who appears: what holds for every scene the video model makes. */
    look: z.string().max(SCENE_MAX).default(''),
    format: socialFormatSchema,
    bpm: z.number().min(40).max(200),
    /** Everything that varies (a key is never struck twice the same way) comes from this number. */
    seed: z.number().int().min(0).max(2 ** 31 - 1),
    cuts: z.array(cutSchema).min(1).max(60).refine((l) => new Set(l.map((c) => c.id)).size === l.length, 'each cut id once'),
    bed: bedSchema.nullable().default(null),
    music: z.array(musicSchema).max(12).default([]),
    /** Sounds placed by hand, in beats from the start of the film. */
    cues: z.array(cueSchema).max(200).default([]),
    /** Loudness the finished film is brought to; the networks turn louder films down. */
    lufs: z.number().min(-30).max(-9).default(-14),
  })
  .strict()
export type Film = z.infer<typeof filmSchema>
export type FilmInput = z.input<typeof filmSchema>

/** The clips, pictures and music a film uses, by name. */
export const filesOf = (film: Film): string[] => [...new Set([...film.cuts.flatMap((c) => ('file' in c.slide ? [c.slide.file] : [])), ...film.music.map((m) => m.file)])]

export const FILM_FILE_KINDS = ['clip', 'picture', 'music'] as const
export type FilmFileKind = (typeof FILM_FILE_KINDS)[number]
export type FilmFile = {
  id: string
  kind: FilmFileKind
  name: string
  /** Who shot or made it and what it may be used for. */
  source: string
  seconds: number | null
  width: number | null
  height: number | null
  /** It has a sound of its own. */
  hasSound: boolean
  size: number
  createdAt: string
}
export type FilmActor = { kind: 'user' | 'agent'; id: string }
export type StoredFilm = { id: string; version: number; film: Film; createdBy: string; createdByKind: FilmActor['kind']; createdAt: string; updatedAt: string; archivedAt: string | null }
export type FilmRenderStatus = 'waiting' | 'drawing' | 'done' | 'failed'
export type FilmRender = { id: string; filmId: string; version: number; status: FilmRenderStatus; progress: number; engine: number; postId: string | null; problem: string | null; createdAt: string; finishedAt: string | null }
