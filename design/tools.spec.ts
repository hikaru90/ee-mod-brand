import { describe, expect, it, vi } from 'vitest'
import { bindTestHost, TestActivations, testBrainPrincipal, TestToolRegistry } from 'eigen-sdk/official/test-kernel'
import type { ToolContext } from 'eigen-sdk/official'
import { InMemoryBrandStore } from '../store'
import { InMemoryDesignAssetStore } from './assets'
import { BASE_KIT } from '../film/sound/kit'
import { testDesign } from './fixture'
import { createDesignService, type DesignDeps } from './service'
import { createBrandDesignTools } from './tools'
import type { Design } from './types'

bindTestHost()

const ctx: ToolContext = { principal: testBrainPrincipal({ id: 'ana', roles: ['admin', 'member'] }, 'orchestrator'), requestId: 'r' }
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1]).toString('base64')

async function wired() {
  const store = new InMemoryBrandStore()
  const assets = new InMemoryDesignAssetStore()
  const deps: DesignDeps = {
    sets: store,
    assets,
    logo: async () => null,
    companyName: async () => 'Example',
    fontCss: async () => '',
    decide: vi.fn(),
    withBrowser: vi.fn(),
    draw: vi.fn(),
    film: vi.fn(),
  }
  const activations = new TestActivations()
  await activations.set('brand', true)
  const registry = new TestToolRegistry({ activations })
  for (const d of createBrandDesignTools({ store, assets, service: () => createDesignService(deps), guides: async () => ({ open: async () => null }), sounds: async () => BASE_KIT })) registry.register(d)
  const run = <T>(name: string, input: unknown = {}) => registry.execute(name, input, ctx) as Promise<T>
  return { store, assets, run }
}

describe('brand design tools', () => {
  it('reading and drawing are open to members; changing it is for owners and admins', () => {
    const roles = Object.fromEntries(createBrandDesignTools().map((t) => [t.name, t.permission.roles]))
    for (const name of ['brand.design_get', 'brand.design_render', 'brand.design_asset_list', 'brand.design_asset_get', 'brand.social_post_design']) expect(roles[name]).toEqual(['admin', 'member', 'agent'])
    for (const name of ['brand.design_draft', 'brand.design_save', 'brand.design_asset_add', 'brand.design_asset_remove']) expect(roles[name]).toEqual(['admin'])
  })

  it('a company without a style starts a draft in plain black on white, and changes it by id', async () => {
    const { run } = await wired()
    const draft = await run<{ setId: string; design: Design }>('brand.design_draft', { name: 'First' })
    const before = draft.design.rules.length
    const color = { id: 'main', name: 'Red', value: '#c8102e' }
    const saved = await run<{ design: Design }>('brand.design_save', { setId: draft.setId, colors: [color], remove: { rules: ['only-ours'] } })
    expect(saved.design.colors[0]).toMatchObject(color)
    expect(saved.design.colors).toHaveLength(draft.design.colors.length)
    expect(saved.design.rules).toHaveLength(before - 1)
  })

  it('refuses a change that cannot be drawn, and one that names a missing picture', async () => {
    const { run } = await wired()
    const { setId } = await run<{ setId: string }>('brand.design_draft', { name: 'First' })
    const layout = (html: string) => ({ setId, layouts: [{ id: 'new', name: 'New', channel: 'canvas', html }] })
    await expect(run('brand.design_save', layout('{{> nope}}'))).rejects.toThrow('nope')
    await expect(run('brand.design_save', layout('<img src="asset:mark">'))).rejects.toThrow('mark')
    await run('brand.design_asset_add', { kind: 'logo', name: 'mark', dataB64: png })
    await expect(run('brand.design_save', layout('<img src="asset:mark">'))).resolves.toBeTruthy()
  })

  it('gives emails as finished sections, and what a new email starts with', async () => {
    const { store, run } = await wired()
    const set = await store.createVisualSet({ name: 'Ours', pickedItemIds: [], cssVars: { '--font-sans': '"Inter"' }, seeds: null, design: testDesign() })
    const out = await run<{ sections: { id: string; html: string }[]; emails: { id: string; sections: { part: string }[] }[]; rules: { never: { text: string }[] } }>('brand.design_get', { for: 'email', setId: set.id })
    expect(out.sections.map((s) => s.id)).toEqual(['mail-title', 'mail-logo'])
    expect(out.sections[0]!.html).toContain('Hello')
    expect(out.emails[0]!.sections.map((s) => s.part)).toEqual(['mail-logo', 'mail-title'])
    expect(out.rules.never.map((r) => r.text)).toEqual(['Bars on the left'])
  })

  it('hands out a picture by its name', async () => {
    const { run } = await wired()
    await run('brand.design_asset_add', { kind: 'logo', name: 'mark', dataB64: png })
    await expect(run('brand.design_asset_get', { name: 'mark' })).resolves.toEqual({ name: 'mark', image: { mime: 'image/png', dataB64: png } })
    await expect(run('brand.design_asset_get', { name: 'gone' })).rejects.toThrow()
    await expect(run('brand.design_asset_get', { name: 'Not A Name' })).rejects.toThrow()
  })

  it('hands out a font file by its id, for a mail to name', async () => {
    const { run } = await wired()
    const dataB64 = Buffer.from('wOF2 a font').toString('base64')
    await run('brand.design_asset_add', { kind: 'font', name: 'Our Serif', weight: '100 900', dataB64 })
    const { assets } = await run<{ assets: { id: string }[] }>('brand.design_asset_list', {})
    await expect(run('brand.design_asset_get', { name: assets[0]!.id })).resolves.toEqual({ name: 'Our Serif', font: { weight: '100 900', style: 'normal', mime: 'font/woff2', dataB64 } })
  })
})
