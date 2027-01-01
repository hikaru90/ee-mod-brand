import { z } from 'zod'
import { actsAsMember, toolLocale, type ToolContext, type ToolDescriptor } from 'eigen-sdk/official'
import { designIdSchema } from '../design/types'
import { SOCIAL_FORMATS, SOCIAL_NETWORKS, socialFormatSchema, socialNetworkSchema } from '../social/types'
import { filmOpSchema } from './edit'
import { say, said } from '../said'
import type { FilmService } from './service'
import { filmSeconds } from './timeline'
import { FILM_FILE_KINDS, FILM_MAX_SECONDS, filmSchema, kitSoundSchema, MOVE_KINDS, SOUND_RECIPES, soundKitSchema, type FilmActor, type StoredFilm } from './types'

/**
 * Brand › Video over MCP and the CLI: everything the page does. An assistant that can neither watch nor
 * listen gets a sheet of pictures and a report of every sound (brand.film_look). Films are working material,
 * so every member and assistant may cut them; the sound kit is the brand's and belongs to owners and admins.
 */

export type BrandFilmToolDeps = { service?: () => FilmService | Promise<FilmService> }

export const VIDEO_TAB_HREF = '/brand/video'
const hrefOf = (filmId: string) => `${VIDEO_TAB_HREF}?film=${filmId}`
const actorOf = (ctx: ToolContext): FilmActor => ({ kind: actsAsMember(ctx.principal) ? 'user' : 'agent', id: ctx.principal.id })

const name = filmSchema.shape.name
const filmId = z.string().uuid()
const b64 = z
  .string()
  .min(1)
  .refine((v) => v.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(v), 'must be base64')
const none = z.object({}).strict()
const idInput = z.object({ filmId }).strict()
const createInput = z
  .object({ name: name.optional(), format: socialFormatSchema.optional(), from: filmId.optional(), film: filmSchema.optional() })
  .strict()
  .refine((i) => i.film !== undefined || i.name !== undefined, { message: 'a new film needs a name', path: ['name'] })
  .refine((i) => i.film === undefined || (i.from === undefined && i.format === undefined && i.name === undefined), { message: 'film stands alone: its name and format are in it', path: ['film'] })
const editInput = z.object({ filmId, version: z.number().int().min(1), ops: z.array(filmOpSchema).min(1).max(100) }).strict()
const restoreInput = z.object({ filmId, version: z.number().int().min(1) }).strict()
const lookInput = z.object({ filmId, at: z.array(z.number().min(0).max(FILM_MAX_SECONDS)).min(1).max(24).optional() }).strict()
const renderInput = z.object({ filmId, networks: z.array(socialNetworkSchema).min(1).default(['instagram', 'linkedin']), wait: z.boolean().default(false) }).strict()
const fileInput = z.object({ kind: z.enum(FILM_FILE_KINDS), name: designIdSchema, source: z.string().trim().min(1).max(300), dataB64: b64 }).strict()
const fileIdInput = z.object({ fileId: z.string().uuid() }).strict()
const kitInput = z
  .object({
    sounds: z.array(kitSoundSchema).max(40).optional(),
    remove: z.array(designIdSchema).max(40).optional(),
    moves: z.partialRecord(z.enum(MOVE_KINDS), designIdSchema.nullable()).optional(),
    cut: designIdSchema.nullable().optional(),
    logo: designIdSchema.nullable().optional(),
  })
  .strict()

const brief = (f: StoredFilm) => ({ filmId: f.id, version: f.version, name: f.film.name, format: f.film.format, seconds: Number(filmSeconds(f.film).toFixed(1)), cuts: f.film.cuts.map((c) => c.id), updatedAt: f.updatedAt, href: hrefOf(f.id) })
const named = (what: string) => (_input: unknown, output?: { name?: string }) => (output?.name ? `${what} the film “${output.name}”` : `${what} a film`)

const FILM_SHAPE = `A film is a moving sketch a video model makes the finished film from, so draw it with layouts, html mock-ups and moves instead of looking for footage. It is { version: 1, name, look, format (${SOCIAL_FORMATS.map((f) => f.id).join(' | ')}), bpm, seed, cuts, bed, music, cues, lufs }, look: what holds for every scene (light, colours, camera, who appears); at most ${FILM_MAX_SECONDS} s. All times are beats (60 / bpm seconds). A cut is { id, beats, slide, scene, moves }. scene: what the finished film really shows here (who, where, light, camera), the video model's instruction; empty: the cut stays as designed. slide is one of: { layout, slots } or { html } from the design system (brand.design_get); { file, from, db, fit, drift, over } a clip or picture of the film library (from: seconds into it, db: the clip's own sound, null = silent, drift in|out: a slow push, over: a layout or html on top); { note } a grey card that only says its scene. The finished clip takes a card's or a sketch's place later ({ file }, with over: the words on top) without touching timing or sound. A move is { target: a part's id or a .class, nth?, kind: ${MOVE_KINDS.join(' | ')}, at, for, stagger, sound?, db }: it makes the kit's sound for its kind unless sound names another or is null; track takes frames [{ at 0–1, x, y, scale, rotate, opacity }].`

export function createBrandFilmTools(deps: BrandFilmToolDeps = {}): ToolDescriptor[] {
  const films = async () => (deps.service ? deps.service() : (await import('../server/film')).liveFilms())
  const open = { roles: ['admin', 'member', 'agent'] }
  const admin = { roles: ['admin'] }

  return [
    {
      name: 'brand.film_list',
      module: 'brand',
      summary: 'The films of the company (Brand › Video), the last changed first: name, format, length, cuts, version, link.',
      auditClass: 'read',
      inputSchema: none,
      permission: open,
      handler: async () => ({ films: (await (await films()).list()).map(brief) }),
    },
    {
      name: 'brand.film_get',
      module: 'brand',
      summary: `One film whole: its document, its version (brand.film_edit needs it), its earlier versions (brand.film_restore) and its last renders with their status and the social post each became. ${FILM_SHAPE}`,
      auditClass: 'read',
      inputSchema: idInput,
      permission: open,
      handler: async (_ctx, input) => {
        const id = idInput.parse(input).filmId
        const service = await films()
        const [film, renders, versions] = await Promise.all([service.required(id), service.renders([id]), service.versions(id)])
        return { ...brief(film), film: film.film, renders, versions }
      },
    },
    {
      name: 'brand.film_create',
      module: 'brand',
      summary: `Start a film. { name, format? } begins with three cuts to fill: a card for someone real, a layout for the point, one for the end. { name, from: filmId } takes another film as the template: same timing, moves and sound, then change the words. { film } brings the whole document. ${FILM_SHAPE} Work in rough cuts: the idea, the timing, the movement and the sound first. Look at it with brand.film_look.`,
      auditClass: 'mutate',
      activity: named('Started'),
      inputSchema: createInput,
      permission: open,
      handler: async (ctx, input) => {
        const i = createInput.parse(input)
        const service = await films()
        const [actor, locale] = [actorOf(ctx), await toolLocale(ctx)]
        const made = i.film
          ? await service.create({ film: i.film, locale, actor })
          : i.from
            ? await service.copy(i.from, i.name!, actor)
            : await service.create({ name: i.name!, format: i.format ?? 'portrait', locale, actor })
        return { ...brief(made), film: made.film }
      },
    },
    {
      name: 'brand.film_edit',
      module: 'brand',
      summary: `Cut a film: small steps in order, all or none. version is the one you read; if someone changed the film since, it is refused and you read it again. Steps ({ do, … }): film { name, look, format, bpm, seed, lufs }; add_cut { cut, after }; remove_cut { cut }; move_cut { cut, after }; split_cut { cut, at }; set_cut { cut, beats, picture, scene, sound }; set_words { cut, words: { slot: text } }; add_move { cut, move }, set_move { cut, move: number, to }, remove_move { cut, move: number }; add_music { music: { file, from, at, beats, db, fadeIn, fadeOut } }, set_music, remove_music; set_bed { bed } (the built-in music: chords and a pattern, or null); add_cue { cue: { sound, at, db } }, set_cue, remove_cue (a sound by hand, in beats from the start). after: the id of the cut before it, null = first. Moves, music and cues are counted from 0. A cut keeps its sounds when it moves or changes length, the ones placed by hand too; a removed cut takes them along. Returns the film and its new version.`,
      auditClass: 'mutate',
      activity: named('Changed'),
      inputSchema: editInput,
      permission: open,
      handler: async (ctx, input) => {
        const i = editInput.parse(input)
        const saved = await (await films()).edit(i.filmId, i.version, i.ops, actorOf(ctx), await toolLocale(ctx))
        return { ...brief(saved), film: saved.film }
      },
    },
    {
      name: 'brand.film_restore',
      module: 'brand',
      summary: 'Go back to an earlier version of a film (brand.film_get lists them), also of one that was put away. It becomes the newest version, so this too can be taken back.',
      auditClass: 'mutate',
      activity: named('Went back to an earlier version of'),
      inputSchema: restoreInput,
      permission: open,
      handler: async (ctx, input) => {
        const i = restoreInput.parse(input)
        const saved = await (await films()).restore(i.filmId, i.version, actorOf(ctx), await toolLocale(ctx))
        return { ...brief(saved), film: saved.film }
      },
    },
    {
      name: 'brand.film_delete',
      module: 'brand',
      summary: 'Put a film away: it leaves the list; brand.film_restore with its last version brings it back. The posts made from it stay.',
      auditClass: 'mutate',
      activity: named('Put away'),
      inputSchema: idInput,
      permission: open,
      handler: async (_ctx, input) => {
        const film = await (await films()).putAway(idInput.parse(input).filmId)
        return { filmId: film.id, name: film.film.name, version: film.version }
      },
    },
    {
      name: 'brand.film_look',
      module: 'brand',
      summary: 'Watch and listen to a film without a screen or a speaker. image: a sheet of pictures, every cut at its beginning, while it moves and at rest, or at the seconds in `at` (up to 24, close together to see a movement). Also the cut list; every sound with its time, what makes it and whether something covers it (buried); the loudness; and notes: cards still to be filled, moves that find nothing, clips that end too early, sounds nobody would hear. Saves nothing.',
      auditClass: 'read',
      inputSchema: lookInput,
      permission: open,
      handler: async (ctx, input) => {
        const i = lookInput.parse(input)
        const { film, sheet, report } = await (await films()).look(i.filmId, { locale: await toolLocale(ctx), ...(i.at ? { at: i.at } : {}) })
        return { ...brief(film), ...report, image: { mime: 'image/jpeg', dataB64: Buffer.from(sheet).toString('base64') } }
      },
    },
    {
      name: 'brand.film_render',
      module: 'brand',
      summary: `Make the MP4 of a film (H.264 with sound) and save it as a draft post in Brand › Social for networks (${SOCIAL_NETWORKS.join(', ')}). Takes about as long as the film or a little more and goes on in the background: brand.film_get shows status, progress and the postId; wait: true answers when it is done. A draft made from this film before gets the new one. Nothing is posted.`,
      auditClass: 'mutate',
      approvalRisk: 'internal',
      activity: named('Finished'),
      inputSchema: renderInput,
      permission: open,
      handler: async (ctx, input) => {
        const i = renderInput.parse(input)
        const service = await films()
        const film = await service.required(i.filmId)
        const { render, finished } = await service.render(i.filmId, { networks: i.networks, actor: actorOf(ctx), locale: await toolLocale(ctx) })
        return { name: film.film.name, render: i.wait ? await finished : render, href: hrefOf(i.filmId) }
      },
    },
    {
      name: 'brand.film_brief',
      module: 'brand',
      summary: 'What a video model is told to make the finished film: prompt for the whole film and, for every cut, its time, its scene, its own prompt and its state (make: the model makes it; ready: a finished clip stands there; drawn: no scene, it stays as designed), and notes on what is still to be said. Written from each cut’s scene, the look and the moves, so change it with brand.film_edit. Saves and sends nothing.',
      auditClass: 'read',
      inputSchema: idInput,
      permission: open,
      handler: async (ctx, input) => {
        const locale = await toolLocale(ctx)
        const { film, brief: made } = await (await films()).brief(idInput.parse(input).filmId, locale)
        return { ...brief(film), prompt: made.prompt, shots: made.shots, notes: made.missing.map((what) => say(said(what === 'scene' ? 'brand_film_brief_no_scene' : 'brand_film_brief_no_look'), locale)) }
      },
    },
    {
      name: 'brand.film_package',
      module: 'brand',
      summary: 'Everything for making the finished film with a video model, as a ZIP: prompt.txt and rough-film.mp4 for the whole film; for every cut a folder with its rough clip, its first and last picture and its own prompt; the cut list, every sound with its time, the whole sound and the voices, effects and music each as a WAV; the film document. Takes about as long as the film or longer. h264 false: the browser of this server could only write VP9, which not every service takes. Nothing is sent anywhere. Read brand.film_brief first: it is quick.',
      auditClass: 'read',
      inputSchema: idInput,
      permission: open,
      handler: async (ctx, input) => {
        const { name: filename, bytes, h264 } = await (await films()).pack(idInput.parse(input).filmId, await toolLocale(ctx))
        return { filename, mime: 'application/zip', h264, dataB64: Buffer.from(bytes).toString('base64') }
      },
    },
    {
      name: 'brand.film_file_list',
      module: 'brand',
      summary: 'The film library: clips, pictures and music films are cut from, with their length, size, whether they have sound, and where they come from (`source`).',
      auditClass: 'read',
      inputSchema: none,
      permission: open,
      handler: async () => ({ files: await (await films()).files() }),
    },
    {
      name: 'brand.film_file_add',
      module: 'brand',
      summary: 'Put a file into the film library: kind clip (an MP4 or MOV with H.264, its sound is taken along), picture (PNG, JPEG, WebP) or music (MP3, WAV, M4A). name: lower-case-with-dashes, what a cut or the music calls it. source: who made it and what it may be used for, for example the licence. The same name takes the old file\'s place in every film: that is how a placeholder or a test recording is swapped.',
      auditClass: 'mutate',
      activity: (_input: unknown, output?: { name?: string }) => (output?.name ? `Added “${output.name}” to the film library` : 'Added a file to the film library'),
      inputSchema: fileInput,
      permission: open,
      handler: async (ctx, input) => {
        const { dataB64, ...file } = fileInput.parse(input)
        return (await films()).addFile({ ...file, bytes: new Uint8Array(Buffer.from(dataB64, 'base64')) }, ctx.principal.id)
      },
    },
    {
      name: 'brand.film_file_remove',
      module: 'brand',
      summary: 'Take a file out of the film library. Refused while a film uses it.',
      auditClass: 'mutate',
      approvalRisk: 'destructive',
      activity: (_input: unknown, output?: { removed?: string }) => (output?.removed ? `Took “${output.removed}” out of the film library` : 'Took a file out of the film library'),
      inputSchema: fileIdInput,
      permission: open,
      handler: async (_ctx, input) => ({ removed: (await (await films()).removeFile(fileIdInput.parse(input).fileId)).name }),
    },
    {
      name: 'brand.sound_get',
      module: 'brand',
      summary: "The company's sound kit: the sounds every film uses, each with one job, which kind of move makes which sound, the sound of a cut and the closing sound.",
      auditClass: 'read',
      inputSchema: none,
      permission: open,
      handler: async (ctx) => {
        const { kit, own } = await (await films()).kit(await toolLocale(ctx))
        return { ...kit, ...(own ? {} : { note: 'The company has not chosen its own sounds yet: this is the kit every company starts with.' }) }
      },
    },
    {
      name: 'brand.sound_save',
      module: 'brand',
      summary: `Change the company's sound kit: sounds are put in by id (one that is there is replaced whole), remove takes ids out, moves sets the sound of a kind of move (null = none), cut and logo the sound of a cut and the closing sound. A sound: { id, name, use: its one job, recipe: ${SOUND_RECIPES.join(' | ')}, notes: semitones from A4, climb: things arriving one after the other step through the notes, seconds, bright 0–1, room 0–1, db }. Every film uses the change at once; a finished post keeps its sound. Refused while a film needs a sound that would be gone.`,
      auditClass: 'mutate',
      activity: () => 'Changed the sounds of the brand',
      inputSchema: kitInput,
      permission: admin,
      handler: async (ctx, input) => {
        const i = kitInput.parse(input)
        const service = await films()
        const { kit } = await service.kit(await toolLocale(ctx))
        const sounds = [...kit.sounds.filter((s) => !i.remove?.includes(s.id)).map((s) => i.sounds?.find((n) => n.id === s.id) ?? s), ...(i.sounds ?? []).filter((n) => !kit.sounds.some((s) => s.id === n.id))]
        const moves = Object.fromEntries(Object.entries({ ...kit.moves, ...i.moves }).filter(([, sound]) => sound !== null))
        return service.saveKit(soundKitSchema.parse({ sounds, moves, cut: i.cut === undefined ? kit.cut : i.cut, logo: i.logo === undefined ? kit.logo : i.logo }), ctx.principal.id)
      },
    },
  ]
}
