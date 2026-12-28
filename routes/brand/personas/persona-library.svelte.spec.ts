import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import { page } from 'vitest/browser'
import type { PersonaApi } from '../../../personas/persona-api'
import { newPersonaContent, personaCreateSchema, type Persona } from '../../../personas/types'
import PersonaLibrary from './persona-library.svelte'

describe('brand personas', () => {
  const mounted: Array<() => void> = []
  afterEach(() => {
    for (const unmount of mounted.splice(0).reverse()) unmount()
  })

  const persona = (over: Record<string, unknown>): Persona => ({
    ...newPersonaContent(personaCreateSchema.parse({ name: 'Jana', ...over })),
    id: crypto.randomUUID(),
    createdAt: '2026-12-28T10:00:00.000Z',
    updatedAt: '2026-12-28T10:00:00.000Z',
  })
  const fakeApi = (over: Partial<PersonaApi> = {}): PersonaApi => ({ create: vi.fn(), update: vi.fn(), remove: vi.fn(async () => undefined), draft: vi.fn(), ...over })
  const setup = (props: Record<string, unknown>) => mounted.push(render(PersonaLibrary, { canEdit: true, personas: [], api: fakeApi(), ...props } as never).unmount)

  it('empty: an admin can add one, a member cannot', async () => {
    setup({})
    await expect.element(page.getByRole('button', { name: 'New persona' })).toBeVisible()
    mounted.pop()!()
    setup({ canEdit: false })
    await expect.element(page.getByText('No personas yet')).toBeVisible()
    expect(page.getByRole('button', { name: 'New persona' }).elements()).toHaveLength(0)
  })

  it('switches between personas and counts what is known and what is guessed', async () => {
    setup({ personas: [persona({ mind: [{ text: 'Wants customers', basis: 'first_hand', source: 'A call' }, { text: 'Fears moving' }] }), persona({ name: 'Thomas', role: 'Agency owner' })] })
    await expect.element(page.getByRole('button', { name: /What we know/ })).toHaveTextContent('1')
    await page.getByRole('button', { name: /Thomas/ }).click()
    await expect.element(page.getByRole('heading', { name: 'Thomas', level: 2 })).toBeVisible()
  })

  it('turns a guess into something heard', async () => {
    const jana = persona({ mind: [{ text: 'Fears moving' }] })
    const update = vi.fn<PersonaApi['update']>(async (_id, changes) => ({ ...jana, ...changes }))
    setup({ personas: [jana], api: fakeApi({ update }) })
    await page.getByRole('button', { name: /^Edit: What’s on Jana’s mind/ }).click()
    await page.getByRole('textbox', { name: 'Source' }).fill('Call, 12 January')
    await page.getByRole('button', { name: 'Save' }).click()
    await vi.waitFor(() => expect(update).toHaveBeenCalledWith(jana.id, { mind: [{ text: 'Fears moving', basis: 'guess', source: 'Call, 12 January' }] }))
    await expect.element(page.getByText('Call, 12 January')).toBeVisible()
  })
})
