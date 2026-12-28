import { beforeEach, describe, expect, it, vi } from 'vitest'
import { bindTestHost } from 'eigen-sdk/official/test-kernel'
import type { ToolPrincipal } from 'eigen-sdk/official'
import { InMemoryGuideStore } from '../guide/store'
import type { GuideChat } from '../guide/suggest'
import { InMemoryPersonaStore } from './store'
import { createBrandPersonaTools } from './tools'
import { basesOf, dayBar, newPersonaContent, personaCreateSchema, type Persona, type PersonaPatch } from './types'

bindTestHost()

const mara = { id: 'mara', kind: 'human', roles: ['admin', 'member'] } as ToolPrincipal
const DRAFT = {
  age: 41,
  quote: 'I only want one place to look.',
  bio: 'Runs a joinery.',
  facts: [{ label: 'Company', text: '6 people' }],
  day: [
    { time: '12:00', text: 'Lunch', reach: '' },
    { time: '07:00', text: 'Opens the workshop', reach: 'Phone' },
    { time: '16:00', text: 'Writes offers', reach: '' },
  ],
  dayEnd: '18:00',
  reads: ['The trade paper'],
  mind: ['Late deliveries'],
  timing: ['After the summer'],
  channel: 'A call',
  opener: 'How do you plan your week?',
  avoid: 'Prices, too early.',
  questions: ['What came first this morning?'],
}

describe('brand.persona_* tools', () => {
  let store: InMemoryPersonaStore
  let chat: ReturnType<typeof vi.fn<GuideChat>>
  const tools = () => createBrandPersonaTools({ personas: store, guides: new InMemoryGuideStore(), chat })
  const call = async <T = Persona>(name: string, input: unknown): Promise<T> => {
    const tool = tools().find((t) => t.name === `brand.persona_${name}`)!
    return (await tool.handler({ principal: mara, requestId: 'r' } as Parameters<typeof tool.handler>[0], tool.inputSchema.parse(input))) as T
  }

  beforeEach(() => {
    store = new InMemoryPersonaStore()
    chat = vi.fn<GuideChat>(async () => ({ choices: [{ message: { content: JSON.stringify(DRAFT) } }] }))
  })

  it('everyone reads; owner, admins and the assistant write; deleting waits for approval', () => {
    const by = Object.fromEntries(tools().map((t) => [t.name, t]))
    expect(by['brand.persona_list'].permission.roles).toEqual(['admin', 'member', 'agent'])
    for (const name of ['create', 'update', 'delete', 'draft']) expect(by[`brand.persona_${name}`].permission.roles).toEqual(['admin', 'agent'])
    expect(by['brand.persona_delete']).toMatchObject({ approvalRisk: 'destructive' })
  })

  it('lists whoever buys first in front, then by when they were added', async () => {
    await call('create', { name: 'Miriam', relation: 'opens_doors' })
    await call('create', { name: 'Thomas', relation: 'buys_later' })
    await call('create', { name: 'Jana' })
    expect((await call<{ personas: Persona[] }>('list', {})).personas.map((p) => p.name)).toEqual(['Jana', 'Thomas', 'Miriam'])
  })

  it('changes only the given fields and puts the day in order', async () => {
    const { id } = await call('create', { name: 'Jana', role: 'Founder', reads: [{ text: 'A newsletter' }] })
    const after = await call('update', { personaId: id, changes: { day: [{ time: '12:00', text: 'Lunch' }, { time: '09:00', text: 'Calls' }] } })
    expect(after.day.map((d) => d.text)).toEqual(['Calls', 'Lunch'])
    expect(after.role).toBe('Founder')
    expect(after.reads).toEqual([{ text: 'A newsletter', basis: 'guess', source: '' }])
  })

  it('wants a source for what was heard or read in a study', async () => {
    const { id } = await call('create', { name: 'Jana' })
    for (const basis of ['first_hand', 'study'])
      await expect(call('update', { personaId: id, changes: { mind: [{ text: 'Wants customers', basis }] } })).rejects.toThrow(/say where this comes from/)
    const after = await call('update', { personaId: id, changes: { mind: [{ text: 'Wants customers', basis: 'first_hand', source: 'Call, 12 January' }] } })
    expect(basesOf(after)).toEqual(['first_hand'])
  })

  it('refuses an empty change, a wrong time and an unknown field', async () => {
    const { id } = await call('create', { name: 'Jana' })
    for (const changes of [{}, { day: [{ time: '25:00', text: 'x' }] }, { mood: 'good' }]) await expect(call('update', { personaId: id, changes })).rejects.toThrow()
  })

  it('takes a persona off the page, and says so when there is none', async () => {
    const { id } = await call('create', { name: 'Jana' })
    await call('delete', { personaId: id })
    expect((await call<{ personas: Persona[] }>('list', {})).personas).toEqual([])
    await expect(call('delete', { personaId: id })).rejects.toThrow(/no longer exists/)
    await expect(call('update', { personaId: id, changes: { role: 'x' } })).rejects.toThrow(/no longer exists/)
  })

  it('drafts with every line a guess, keeps the given name and job, and saves nothing', async () => {
    const draft = await call<PersonaPatch>('draft', { name: 'Ida', role: 'Joiner', about: 'Hates paperwork', locale: 'en' })
    expect(draft).toMatchObject({ name: 'Ida', role: 'Joiner', quote: { basis: 'guess' } })
    expect(draft.day!.map((d) => d.time)).toEqual(['07:00', '12:00', '16:00'])
    expect(new Set(basesOf(newPersonaContent(personaCreateSchema.parse(draft))))).toEqual(new Set(['guess']))
    expect(JSON.stringify(chat.mock.calls[0]![0].messages)).toContain('Hates paperwork')
    expect((await call<{ personas: Persona[] }>('list', {})).personas).toEqual([])
  })

  it('gives up on a draft it cannot read after three tries', async () => {
    chat.mockResolvedValue({ choices: [{ message: { content: '{"age":"old"}' } }] })
    await expect(call('draft', { name: 'Ida', role: 'Joiner' })).rejects.toThrow(/couldn’t be read/)
    expect(chat).toHaveBeenCalledTimes(3)
  })
})

describe('dayBar', () => {
  const day = (...times: string[]) => times.map((time) => ({ time, text: 'x', basis: 'guess' as const, source: '', reach: '' }))
  it('measures each row to the next, the last to the end of the day', () => {
    expect(dayBar({ day: day('07:30', '09:00'), dayEnd: '10:00' })).toEqual({ lengths: [90, 60], end: '10:00' })
  })
  it('without a usable end the last row takes an hour, never past midnight', () => {
    expect(dayBar({ day: day('09:00'), dayEnd: '08:00' })).toEqual({ lengths: [60], end: '10:00' })
    expect(dayBar({ day: day('23:30'), dayEnd: '' })).toEqual({ lengths: [30], end: '24:00' })
    expect(dayBar({ day: [], dayEnd: '' })).toEqual({ lengths: [], end: '' })
  })
})
