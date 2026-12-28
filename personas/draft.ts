import { z } from 'zod'
import { extractChatContent, parseLlmJsonPayload, type ChatMessage } from 'eigen-sdk/official'
import { writtenSoFar, type Guide } from '../guide/progress'
import type { Locale } from '../guide/steps'
import type { GuideChat } from '../guide/suggest'
import { GuideError } from '../guide/types'
import { said } from '../said'
import { clockSchema, type PersonaPatch } from './types'

/**
 * A first draft of a persona, written by the language model from what the company wrote about itself and
 * the person asking says about them. It only writes: every line comes back as a guess (a model has heard
 * nobody), and who they are to the company stays the person's choice. Nothing is saved.
 */

const ATTEMPTS = 3

export type DraftAsk = { name: string; role: string; about: string; locale: Locale }

export function draftMessages(guide: Guide | null, ask: DraftAsk): ChatMessage[] {
  const language = ask.locale === 'de' ? 'German' : 'English'
  const system = [
    'You help a company picture one of its customers, so that whoever writes to them understands their day. You write a persona: an invented person. A human checks every line afterwards and replaces it with what customers really say.',
    'Write what a camera could have seen: what they do, read, open and ask. No character judgments, no clichés about age, gender or origin.',
    'Name real publications, places online and habits only where people in this job in this country plausibly use them. Give no numbers, percentages, studies or sources, and never claim that somebody said something.',
    'Use the name and the job you are given. Refer to the person by name, never with he or she.',
    'Plain everyday words, short sentences, no advertising language, no dashes, no exclamation marks.',
    `Write in ${language}.`,
    'Return JSON only, in this shape:',
    JSON.stringify({
      age: 41,
      quote: 'one sentence this person might say about the problem the company solves',
      bio: 'two or three sentences: work, responsibility, what a day is full of',
      facts: [{ label: 'two or three words, such as Company, Tools today, Who decides', text: 'a few words' }],
      day: [{ time: '07:30', text: 'what they do, a few words', reach: 'only where a message would reach them well: the channel in one or two words (LinkedIn, Email, Phone, In person), else an empty string' }],
      dayEnd: '22:00',
      reads: ['what they read or listen to, one per line'],
      mind: ['what worries them or what they want, one per line'],
      timing: ['a moment when getting in touch fits, one per line'],
      channel: 'the best way to make the first contact, a few words',
      opener: 'the first sentence or question to them',
      avoid: 'what to leave out of the first message, and why, in one sentence',
      questions: ['a question to ask a real customer that would confirm or correct this persona'],
    }),
    'Three facts, six to eight rows for the day in order, three to five lines in each list, four questions.',
  ]
  return [
    { role: 'system', content: system.join('\n') },
    { role: 'user', content: JSON.stringify({ persona: { name: ask.name, job: ask.role, what_we_know_about_them: ask.about }, the_company_wrote: guide ? writtenSoFar(guide) : {} }, null, 1) },
  ]
}

const line = z.string().trim().min(1).max(300)
const list = z.array(line).min(1).max(8)
const output = z.object({
  age: z.number().int().min(14).max(110),
  quote: line,
  bio: z.string().trim().min(1).max(600),
  facts: z.array(z.object({ label: z.string().trim().min(1).max(60), text: line })).min(1).max(6),
  day: z.array(z.object({ time: clockSchema, text: line, reach: z.string().trim().max(40).default('') })).min(3).max(12),
  dayEnd: clockSchema,
  reads: list,
  mind: list,
  timing: list,
  channel: line,
  opener: line,
  avoid: line,
  questions: list,
})

const guessed = (text: string) => ({ text, basis: 'guess' as const, source: '' })

export async function draftPersona(chat: GuideChat, guide: Guide | null, ask: DraftAsk, userId: string): Promise<PersonaPatch> {
  const messages = draftMessages(guide, ask)
  let lastError = ''
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const response = await chat({ userId, messages, temperature: 0.7, task: 'branding.persona_draft', responseFormat: 'json_object' })
    try {
      const d = output.parse(parseLlmJsonPayload(extractChatContent(response)))
      return {
        ...d,
        name: ask.name,
        role: ask.role,
        quote: guessed(d.quote),
        day: d.day.map((r) => ({ time: r.time, reach: r.reach, ...guessed(r.text) })).sort((a, b) => a.time.localeCompare(b.time)),
        reads: d.reads.map(guessed),
        mind: d.mind.map(guessed),
        timing: d.timing.map(guessed),
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err)
      console.warn('[brand.persona_draft] attempt failed', { attempt, error: lastError.slice(0, 200) })
    }
  }
  throw new GuideError('upstream', said('brand_persona_ai_unreadable', { tries: ATTEMPTS }))
}
