import { brandRequestError } from '../routes/brand/brand-errors'
import type { SocialDesign, SocialNetwork, SocialPost } from '../social/types'
import type { AssetAdd } from './assets'
import type { Design, DesignAsset, DesignColor, DesignLayout, DesignPart, DesignRule, DesignType } from './types'

/** The Design system pages' calls: each one a client of its brand.design_* tool. */
export type DesignChange = {
  colors?: DesignColor[]
  type?: DesignType[]
  parts?: DesignPart[]
  layouts?: DesignLayout[]
  rules?: DesignRule[]
  css?: string
  minCanvasText?: number
  motionSeconds?: number
  email?: Design['email']
  remove?: Partial<Record<'colors' | 'type' | 'parts' | 'layouts' | 'rules', string[]>>
}
export type DesignedPost = { postId?: string; title?: string; networks?: SocialNetwork[] } & Pick<SocialDesign, 'format' | 'slides' | 'motion'>

export type DesignApi = {
  /** A draft to change: a copy of the one in use, or of an earlier version. */
  adapt(setId?: string): Promise<{ id: string }>
  /** A company without a style starts one from plain black on white. */
  start(name: string): Promise<{ setId: string }>
  save(setId: string, change: DesignChange): Promise<Design>
  addAsset(asset: AssetAdd): Promise<DesignAsset & { url: string }>
  removeAsset(id: string): Promise<void>
  post(input: DesignedPost): Promise<SocialPost>
}

export function designApi(what: string, f: typeof fetch = fetch): DesignApi {
  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await f(`/api/brand${path}`, { method, headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
    if (!res.ok) throw brandRequestError(res.status, await res.text(), what)
    return (await res.json()) as T
  }
  return {
    adapt: (setId) => call('POST', '/style/adapt', setId === undefined ? {} : { setId }),
    start: (name) => call('POST', '/design/draft', { name }),
    save: async (setId, change) => (await call<{ design: Design }>('POST', `/design/sets/${setId}`, change)).design,
    addAsset: (asset) => call('POST', '/design/assets', asset),
    removeAsset: async (id) => void (await call('DELETE', `/design/assets/${id}`)),
    post: (input) => call('POST', '/social/designed', input),
  }
}
