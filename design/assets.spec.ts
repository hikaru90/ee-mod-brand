import { describe, expect, it } from 'vitest'
import { assetAddSchema, InMemoryDesignAssetStore, readAsset } from './assets'

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1]).toString('base64')
const woff2 = Buffer.from('wOF2....').toString('base64')

describe('the files of the design system', () => {
  it('takes a font and a picture by what their bytes are', () => {
    expect(readAsset({ kind: 'font', name: 'Geist Serif', weight: '100 900', dataB64: woff2 })).toMatchObject({ mime: 'font/woff2', weight: '100 900', style: 'normal' })
    expect(readAsset({ kind: 'logo', name: 'mark', dataB64: png })).toMatchObject({ mime: 'image/png', weight: null, style: null })
  })

  it('refuses a file that is something else, and the name of the company logo', () => {
    expect(() => readAsset({ kind: 'font', name: 'Geist', dataB64: png })).toThrow()
    expect(() => readAsset({ kind: 'image', name: 'x', dataB64: Buffer.from('<svg/>').toString('base64') })).toThrow()
    expect(assetAddSchema.safeParse({ kind: 'logo', name: 'company-logo', dataB64: png }).success).toBe(false)
  })

  it('the same name again takes the place of the old file; other weights of a font stay', async () => {
    const store = new InMemoryDesignAssetStore()
    await store.put(readAsset({ kind: 'logo', name: 'mark', dataB64: png }))
    const second = await store.put(readAsset({ kind: 'image', name: 'mark', dataB64: png }))
    await store.put(readAsset({ kind: 'font', name: 'Inter', weight: '400', dataB64: woff2 }))
    await store.put(readAsset({ kind: 'font', name: 'Inter', weight: '500', dataB64: woff2 }))
    const list = await store.list()
    expect(list).toHaveLength(3)
    expect(list.filter((a) => a.name === 'mark').map((a) => a.id)).toEqual([second.id])
  })
})
