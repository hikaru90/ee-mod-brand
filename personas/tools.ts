import { z } from 'zod'
import type { ToolDescriptor } from 'eigen-sdk/official'
import { brandDb } from '../context'
import type { GuideStore } from '../guide/store'
import { liveGuideChat, type GuideChat } from '../guide/suggest'
import { aiFailure, liveGuideStore } from '../guide/tools'
import { GuideError } from '../guide/types'
import { said } from '../said'
import { draftPersona } from './draft'
import type { PersonaStore } from './store'
import { newPersonaContent, personaCreateSchema, personaPatchSchema, PERSONA_BASES, PERSONA_PORTRAITS, PERSONA_RELATIONS } from './types'

/** Kernel tools for Brand › Personas: everyone in the company reads them; owner, admins and the assistant write. */
export type BrandPersonaToolDeps = {
  personas?: PersonaStore
  /** The guideline a draft is written from. */
  guides?: GuideStore
  chat?: GuideChat
}

export async function livePersonaStore(): Promise<PersonaStore> {
  const { DbPersonaStore } = await import('./store')
  return new DbPersonaStore(async () => brandDb())
}

const listInput = z.object({}).strict()
const updateInput = z.object({ personaId: z.string().uuid(), changes: personaPatchSchema.refine((c) => Object.keys(c).length > 0, { message: 'Nothing to change.' }) }).strict()
const idInput = z.object({ personaId: z.string().uuid() }).strict()
const draftInput = z
  .object({ name: z.string().trim().min(1).max(60), role: z.string().trim().min(1).max(120), about: z.string().trim().max(1_000).default(''), locale: z.enum(['en', 'de']).default('en') })
  .strict()

const FIELDS = `Fields: name, age, role, relation (${PERSONA_RELATIONS.join(', ')}), portrait (${PERSONA_PORTRAITS.join(', ')}), quote { text, basis, source }, bio, facts [{ label, text }], day [{ time "HH:MM", text, basis, source, reach = the channel when they are easy to reach then, else "" }], dayEnd "HH:MM", dayNote, reads / mind / timing (what they read, what is on their mind, when to get in touch) as [{ text, basis, source }], channel, opener, avoid (how to start, what to leave out), questions [text]. basis is ${PERSONA_BASES.join(', ')}: first_hand = a customer said or did it, study = a study or statistic, both need a source; everything else is a guess and must say so.`

export function createBrandPersonaTools(deps: BrandPersonaToolDeps = {}): ToolDescriptor[] {
  const personas = async () => deps.personas ?? (await livePersonaStore())
  const guides = async () => deps.guides ?? (await liveGuideStore())
  const chat = deps.chat ?? liveGuideChat
  const read = { roles: ['admin', 'member', 'agent'] }
  const write = { roles: ['admin', 'agent'] }
  const missing = () => new GuideError('not_found', said('brand_persona_missing'))

  return [
    {
      name: 'brand.persona_list',
      module: 'brand',
      summary: `Read the company’s personas (Company → Brand → Personas): the invented people who stand for its customers, whoever buys first in front, each with their day, what they read, what is on their mind, when and how to get in touch, and what to leave out. Read them before you write outreach, a post, a mail or a page for customers, and write for the one it is meant for. Treat a guess as a guess: never state it to a customer as a fact. ${FIELDS}`,
      auditClass: 'read',
      inputSchema: listInput,
      permission: read,
      handler: async () => ({ personas: await (await personas()).list() }),
    },
    {
      name: 'brand.persona_create',
      module: 'brand',
      summary: `Add a persona to the brand. Only name is required. An invented person: never use a real customer’s name or details that identify one. ${FIELDS}`,
      auditClass: 'mutate',
      activity: () => 'Added a persona to the brand',
      inputSchema: personaCreateSchema,
      permission: write,
      handler: async (ctx, input) => (await personas()).create(newPersonaContent(personaCreateSchema.parse(input)), ctx.principal.id),
    },
    {
      name: 'brand.persona_update',
      module: 'brand',
      summary: `Change a persona: only the fields in \`changes\` are replaced; a list is replaced as a whole, so send all of its rows. When a customer confirms or corrects a guess, change that line, set its basis to first_hand and say in source when and where it was heard. ${FIELDS}`,
      auditClass: 'mutate',
      activity: () => 'Changed a persona of the brand',
      inputSchema: updateInput,
      permission: write,
      handler: async (ctx, input) => {
        const { personaId, changes } = updateInput.parse(input)
        const persona = await (await personas()).update(personaId, changes, ctx.principal.id)
        if (!persona) throw missing()
        return persona
      },
    },
    {
      name: 'brand.persona_delete',
      module: 'brand',
      summary: 'Take a persona off the brand. It is put away in the database, not erased.',
      auditClass: 'mutate',
      approvalRisk: 'destructive',
      activity: () => 'Deleted a persona of the brand',
      inputSchema: idInput,
      permission: write,
      handler: async (ctx, input) => {
        const { personaId } = idInput.parse(input)
        if (!(await (await personas()).archive(personaId, ctx.principal.id))) throw missing()
        return { deleted: personaId }
      },
    },
    {
      name: 'brand.persona_draft',
      module: 'brand',
      summary:
        'Have the language model write a first draft of a persona from the brand guideline and what you say about them: name and role (their job) are required, about is what is already known. Every line comes back as a guess. locale en|de. Saves nothing: add it with brand.persona_create.',
      auditClass: 'read',
      inputSchema: draftInput,
      permission: write,
      handler: async (ctx, input) => {
        const ask = draftInput.parse(input)
        try {
          return await draftPersona(chat, await (await guides()).open(), ask, ctx.principal.id)
        } catch (err) {
          throw aiFailure(err)
        }
      },
    },
  ]
}
