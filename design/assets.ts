import { randomUUID } from 'node:crypto'
import { and, asc, eq, ne } from 'drizzle-orm'
import { z } from 'zod'
import { brandDb, type DbHandle } from '../context'
import { brandDesignAssets } from '../schema'
import { said } from '../said'
import { COMPANY_LOGO, DesignError, designIdSchema, type DesignAsset } from './types'

/**
 * The files of the design system: fonts that are no Google font (or are the company's own), logos and
 * pictures. Company-level: every version of the style uses the same files, so taking one away is refused
 * while the style in use names it (design/tools.ts).
 */

export const ASSET_MAX_BYTES = 3 * 1024 * 1024
const base64 = z.string().min(1).max(Math.ceil((ASSET_MAX_BYTES * 4) / 3) + 4).regex(/^[A-Za-z0-9+/]*={0,2}$/, 'must be base64')

export const assetAddSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('font'),
      /** The family as the style names it. */
      name: z.string().trim().regex(/^[\p{L}\p{N}][\p{L}\p{N} _-]{0,79}$/u, 'a font family name'),
      weight: z.string().regex(/^[1-9]00( [1-9]00)?$/, 'a weight like 400, or a range like 100 900').default('400'),
      style: z.enum(['normal', 'italic']).default('normal'),
      dataB64: base64,
    })
    .strict(),
  z.object({ kind: z.enum(['logo', 'image']), name: designIdSchema.refine((v) => v !== COMPANY_LOGO, 'company-logo is the logo from the company settings'), dataB64: base64 }).strict(),
])
export type AssetAdd = z.input<typeof assetAddSchema>

export type DesignAssetFile = DesignAsset & { bytes: Uint8Array }
type NewAsset = Pick<DesignAssetFile, 'kind' | 'name' | 'weight' | 'style' | 'mime' | 'bytes'>

export type DesignAssetStore = {
  list(): Promise<DesignAsset[]>
  file(id: string): Promise<DesignAssetFile | null>
  /** Same name (a font: same family, weight and style) → the new file takes its place, under a new id. */
  put(asset: NewAsset, by: string): Promise<DesignAsset>
  remove(id: string): Promise<DesignAsset | null>
}

const starts = (bytes: Uint8Array, magic: number[], at = 0) => magic.every((b, i) => bytes[at + i] === b)
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0))

/** What the bytes are, by their own header; null for anything the design system does not take. SVG is not taken: it can carry scripts, and emails can't show it (parts may hold inline SVG). */
export function mimeOf(kind: DesignAsset['kind'], bytes: Uint8Array): string | null {
  if (kind === 'font') return starts(bytes, ascii('wOF2')) ? 'font/woff2' : null
  if (starts(bytes, [0x89, 0x50, 0x4e, 0x47])) return 'image/png'
  if (starts(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (starts(bytes, ascii('RIFF')) && starts(bytes, ascii('WEBP'), 8)) return 'image/webp'
  return null
}

export function readAsset(raw: AssetAdd): NewAsset {
  const input = assetAddSchema.parse(raw)
  const bytes = new Uint8Array(Buffer.from(input.dataB64, 'base64'))
  if (bytes.byteLength > ASSET_MAX_BYTES) throw new DesignError('invalid', said('brand_ds_asset_large', { mb: ASSET_MAX_BYTES / 1024 / 1024 }))
  const mime = mimeOf(input.kind, bytes)
  if (!mime) throw new DesignError('invalid', said(input.kind === 'font' ? 'brand_ds_asset_not_font' : 'brand_ds_asset_not_image'))
  return { kind: input.kind, name: input.name, weight: input.kind === 'font' ? input.weight : null, style: input.kind === 'font' ? input.style : null, mime, bytes }
}

const same = (a: Pick<DesignAsset, 'kind' | 'name' | 'weight' | 'style'>, b: Pick<DesignAsset, 'kind' | 'name' | 'weight' | 'style'>) =>
  a.name === b.name && (a.kind === 'font') === (b.kind === 'font') && a.weight === b.weight && a.style === b.style

export class InMemoryDesignAssetStore implements DesignAssetStore {
  private files: DesignAssetFile[] = []
  async list() {
    return this.files.map(({ bytes: _bytes, ...a }) => a)
  }
  async file(id: string) {
    return this.files.find((f) => f.id === id) ?? null
  }
  async put(asset: NewAsset) {
    const file = { ...asset, id: randomUUID(), createdAt: new Date().toISOString() }
    this.files = [...this.files.filter((f) => !same(f, file)), file]
    const { bytes: _bytes, ...out } = file
    return out
  }
  async remove(id: string) {
    const gone = this.files.find((f) => f.id === id) ?? null
    this.files = this.files.filter((f) => f.id !== id)
    return gone
  }
}

const COLUMNS = {
  id: brandDesignAssets.id,
  kind: brandDesignAssets.kind,
  name: brandDesignAssets.name,
  weight: brandDesignAssets.weight,
  style: brandDesignAssets.style,
  mime: brandDesignAssets.mime,
  createdAt: brandDesignAssets.createdAt,
}
const shown = <T extends { createdAt: Date }>(row: T) => ({ ...row, createdAt: row.createdAt.toISOString() })

export class DbDesignAssetStore implements DesignAssetStore {
  constructor(private readonly db: DbHandle) {}
  private async open() {
    return typeof this.db === 'function' ? await this.db() : this.db
  }
  async list() {
    return (await (await this.open()).select(COLUMNS).from(brandDesignAssets).orderBy(asc(brandDesignAssets.kind), asc(brandDesignAssets.name))).map(shown)
  }
  async file(id: string) {
    const [row] = await (await this.open()).select().from(brandDesignAssets).where(eq(brandDesignAssets.id, id)).limit(1)
    return row ? { ...shown(row), bytes: new Uint8Array(row.bytes) } : null
  }
  async put(asset: NewAsset, by: string) {
    return (await this.open()).transaction(async (tx) => {
      const name = eq(brandDesignAssets.name, asset.name)
      await tx
        .delete(brandDesignAssets)
        .where(
          asset.kind === 'font'
            ? and(name, eq(brandDesignAssets.kind, 'font'), eq(brandDesignAssets.weight, asset.weight!), eq(brandDesignAssets.style, asset.style!))
            : and(name, ne(brandDesignAssets.kind, 'font')),
        )
      const [row] = await tx.insert(brandDesignAssets).values({ ...asset, createdBy: by }).returning(COLUMNS)
      if (!row) throw new Error('brand design asset insert returned no row')
      return shown(row)
    })
  }
  async remove(id: string) {
    const [row] = await (await this.open()).delete(brandDesignAssets).where(eq(brandDesignAssets.id, id)).returning(COLUMNS)
    return row ? shown(row) : null
  }
}

export const defaultDesignAssetStore = (): DesignAssetStore => new DbDesignAssetStore(() => brandDb())
export const assetUrl = (id: string) => `/api/brand/design/assets/${id}`
