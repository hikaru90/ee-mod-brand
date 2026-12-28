import { z } from 'zod'

/**
 * Personas (Brand › Personas, owner 2026-12-28): invented people who stand for the company's customers,
 * so whoever writes to them knows their day, what they read and what worries them. Every line says what
 * it rests on: heard first-hand, a study, or a guess. The first two name their source.
 */

export const PERSONA_BASES = ['first_hand', 'study', 'guess'] as const
export type PersonaBasis = (typeof PERSONA_BASES)[number]
/** What they are to the company. Also the order on the page: whoever buys first stands first. */
export const PERSONA_RELATIONS = ['buys_first', 'buys_later', 'opens_doors'] as const
export type PersonaRelation = (typeof PERSONA_RELATIONS)[number]
/** The drawn portraits (routes/brand/personas/portrait.svelte). */
export const PERSONA_PORTRAITS = ['bob', 'beard', 'bun', 'curls', 'short', 'bald'] as const
export type PersonaPortrait = (typeof PERSONA_PORTRAITS)[number]

export const PERSONA_LIMITS = { facts: 6, day: 16, lines: 12, questions: 12 } as const

const short = z.string().trim().max(120)
const text = z.string().trim().max(600)
const filled = z.string().trim().min(1).max(300)
export const clockSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'must be a time like 09:30')

const NEEDS_SOURCE = { path: ['source'], message: 'say where this comes from (first_hand and study need a source), or mark it as a guess' }
const sourced = (v: { text: string; basis: PersonaBasis; source: string }) => v.basis === 'guess' || v.text === '' || v.source !== ''

const basis = z.enum(PERSONA_BASES).default('guess')
const source = z.string().trim().max(300).default('')
export const personaLineSchema = z.object({ text: filled, basis, source }).strict().refine(sourced, NEEDS_SOURCE)
export const personaDaySchema = z
  .object({ time: clockSchema, text: filled, basis, source, reach: z.string().trim().max(40).default('') })
  .strict()
  .refine(sourced, NEEDS_SOURCE)
const quoteSchema = z.object({ text, basis, source }).strict().refine(sourced, NEEDS_SOURCE)

const lines = z.array(personaLineSchema).max(PERSONA_LIMITS.lines)
const day = z
  .array(personaDaySchema)
  .max(PERSONA_LIMITS.day)
  .transform((rows) => [...rows].sort((a, b) => a.time.localeCompare(b.time)))

const FIELDS = {
  name: z.string().trim().min(1).max(60),
  age: z.number().int().min(14).max(110).nullable(),
  role: short,
  relation: z.enum(PERSONA_RELATIONS),
  portrait: z.enum(PERSONA_PORTRAITS),
  quote: quoteSchema,
  bio: text,
  facts: z.array(z.object({ label: z.string().trim().min(1).max(60), text: filled }).strict()).max(PERSONA_LIMITS.facts),
  dayNote: text,
  day,
  /** When the last thing of the day ends; empty = an hour after it began. */
  dayEnd: z.union([z.literal(''), clockSchema]),
  reads: lines,
  mind: lines,
  timing: lines,
  channel: text,
  opener: text,
  avoid: text,
  questions: z.array(filled).max(PERSONA_LIMITS.questions),
}

export const personaContentSchema = z.object(FIELDS).strict()
export type PersonaContent = z.output<typeof personaContentSchema>
export type PersonaLine = PersonaContent['reads'][number]
export type PersonaDayRow = PersonaContent['day'][number]
export type Persona = PersonaContent & { id: string; createdAt: string; updatedAt: string }

const EMPTY: Omit<PersonaContent, 'name'> = {
  age: null,
  role: '',
  relation: 'buys_first',
  portrait: 'bob',
  quote: { text: '', basis: 'guess', source: '' },
  bio: '',
  facts: [],
  dayNote: '',
  day: [],
  dayEnd: '',
  reads: [],
  mind: [],
  timing: [],
  channel: '',
  opener: '',
  avoid: '',
  questions: [],
}

export const personaPatchSchema = personaContentSchema.partial()
export type PersonaPatch = z.output<typeof personaPatchSchema>
export const personaCreateSchema = personaPatchSchema.required({ name: true })
export type PersonaInput = z.input<typeof personaCreateSchema>

export const newPersonaContent = (input: z.output<typeof personaCreateSchema>): PersonaContent => ({ ...structuredClone(EMPTY), ...input })

/** Every line that carries a basis: what the page counts as known or guessed. */
export function basesOf(p: PersonaContent): PersonaBasis[] {
  return [...(p.quote.text ? [p.quote] : []), ...p.day, ...p.reads, ...p.mind, ...p.timing].map((l) => l.basis)
}

const minutes = (clock: string): number => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3))
const clockOf = (min: number): string => (min >= 1440 ? '24:00' : `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`)

/** The day as a bar: each row's length in minutes (until the next one begins), and when the day ends. */
export function dayBar(p: Pick<PersonaContent, 'day' | 'dayEnd'>): { lengths: number[]; end: string } {
  if (p.day.length === 0) return { lengths: [], end: '' }
  const starts = p.day.map((d) => minutes(d.time))
  const last = starts.at(-1)!
  const wanted = p.dayEnd ? minutes(p.dayEnd) : 0
  const end = wanted > last ? wanted : Math.min(1440, last + 60)
  return { lengths: starts.map((s, i) => (starts[i + 1] ?? end) - s), end: clockOf(end) }
}
