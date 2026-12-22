import { describe, expect, it } from 'vitest'
import type { ToolContext } from 'eigen-sdk/official'
import { bindTestHost, TestActivations, TestToolRegistry } from 'eigen-sdk/official/test-kernel'
import { InMemoryBrandStore, REQUIRED_VISUAL_ROLES, type BrandVisualSet } from '../store'
import { createBrandStyleTools } from './style-tools'

// toolError throws the SDK host's refusal: the test host's (code on the error).
bindTestHost()

const human = (roles: string[]): ToolContext => ({ principal: { id: 'p1', kind: 'human', roles }, requestId: 'r1' })
const admin = human(['admin'])
const member = human(['member'])
const agent: ToolContext = { principal: { id: 'orch', kind: 'agent', roles: ['owner', 'admin', 'agent'] }, requestId: 'r2' }
const PICK = '7a000000-0000-4000-8000-00000000000a'

const vars = (primary: string) => ({ ...Object.fromEntries(REQUIRED_VISUAL_ROLES.map((role) => [`--${role}`, 'x'])), '--primary': primary })

async function setup() {
  const store = new InMemoryBrandStore()
  const activations = new TestActivations()
  await activations.set('brand', true)
  const registry = new TestToolRegistry({ activations, gated: new Set(['brand.visual_set_activate']) })
  for (const tool of createBrandStyleTools(store)) registry.register(tool)
  const draft = (name: string, primary: string) => store.createVisualSet({ name, pickedItemIds: [PICK], cssVars: vars(primary), darkCssVars: vars('#111') })
  return { store, registry, draft }
}

describe('brand.style_use', () => {
  it('an admin’s click makes a draft the style and retires the previous one, without an approval', async () => {
    const { store, registry, draft } = await setup()
    const [first, second] = [await draft('First', '#a00'), await draft('Second', '#0a0')]
    await registry.execute('brand.style_use', { setId: first.id }, admin)
    expect((await store.getActiveVisualSet()).id).toBe(first.id)
    await registry.execute('brand.style_use', { setId: second.id }, admin)
    expect((await store.getActiveVisualSet()).id).toBe(second.id)
    expect((await store.getVisualSet(first.id))?.status).toBe('retired')
  })

  it('refuses a member and an agent, whatever its roles', async () => {
    const { store, registry, draft } = await setup()
    const set = await draft('First', '#a00')
    for (const who of [member, agent])
      await expect(registry.execute('brand.style_use', { setId: set.id }, who)).rejects.toMatchObject({ code: 'permission_denied' })
    expect(await store.findActiveVisualSet()).toBeNull()
  })
})

describe('brand.style_adapt', () => {
  it('copies the style in use into a draft, hand-set values included, and leaves the style in use alone', async () => {
    const { store, registry, draft } = await setup()
    const set = await draft('Ours', '#a00')
    await store.updateVisualSet({ setId: set.id, pins: { '--primary': '#a00' } })
    await store.activateVisualSet(set.id)
    const copy = (await registry.execute('brand.style_adapt', {}, admin)) as BrandVisualSet
    expect(copy).toMatchObject({ status: 'draft', name: 'Ours', cssVars: vars('#a00'), darkCssVars: vars('#111'), pins: { '--primary': '#a00' } })
    expect(copy.id).not.toBe(set.id)
    expect((await store.getActiveVisualSet()).id).toBe(set.id)
  })

  it('without a style there is nothing to adapt; members and agents may not', async () => {
    const { store, registry } = await setup()
    await expect(registry.execute('brand.style_adapt', {}, admin)).rejects.toMatchObject({ code: 'invalid_input' })
    for (const who of [member, agent])
      await expect(registry.execute('brand.style_adapt', {}, who)).rejects.toMatchObject({ code: 'permission_denied' })
    expect(await store.listVisualSets()).toEqual([])
  })
})
