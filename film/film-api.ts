import { brandRequestError } from '../routes/brand/brand-errors'
import type { SocialFormatId, SocialNetwork } from '../social/types'
import type { FilmOp } from './edit'
import type { Film, FilmFile, FilmFileKind, FilmRender, KitSound, SoundKit } from './types'

/** Brand › Video's calls: each one a client of its brand.film_* or brand.sound_* tool. */
type Changed = { filmId: string; version: number; film: Film; updatedAt: string }
export type FilmApi = {
  read(id: string): Promise<Changed>
  create(input: { name: string; format: SocialFormatId } | { name: string; from: string }): Promise<Changed>
  edit(id: string, version: number, ops: FilmOp[]): Promise<Changed>
  restore(id: string, version: number): Promise<Changed>
  remove(id: string): Promise<void>
  /** Everything for the finished film as a ZIP; `h264`: whether its videos already are. */
  package(id: string): Promise<{ name: string; bytes: Uint8Array; h264: boolean }>
  render(id: string, networks: SocialNetwork[]): Promise<{ render: FilmRender }>
  addFile(file: { kind: FilmFileKind; name: string; source: string; bytes: Blob | null; sound: Uint8Array | null }): Promise<FilmFile>
  removeFile(id: string): Promise<void>
  saveSounds(change: { sounds?: KitSound[]; moves?: SoundKit['moves']; cut?: string | null }): Promise<SoundKit>
}

export function filmApi(what: string, f: typeof fetch = fetch): FilmApi {
  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const form = body instanceof FormData
    const res = await f(`/api/brand/video${path}`, { method, ...(body === undefined ? {} : form ? { body } : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) })
    if (!res.ok) throw brandRequestError(res.status, await res.text(), what)
    return (await res.json()) as T
  }
  return {
    read: (id) => call('GET', `/films/${id}`),
    create: (input) => call('POST', '/films', input),
    edit: (id, version, ops) => call('PATCH', `/films/${id}`, { version, ops }),
    restore: (id, version) => call('POST', `/films/${id}/restore`, { version }),
    remove: async (id) => void (await call('DELETE', `/films/${id}`)),
    package: async (id) => {
      const res = await f(`/api/brand/video/films/${id}/package`)
      if (!res.ok) throw brandRequestError(res.status, await res.text(), what)
      return { name: decodeURIComponent(/filename\*=UTF-8''(.+)$/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? 'film.zip'), bytes: new Uint8Array(await res.arrayBuffer()), h264: res.headers.get('x-film-h264') === '1' }
    },
    render: (id, networks) => call('POST', `/films/${id}/render`, { networks }),
    addFile: ({ kind, name, source, bytes, sound }) => {
      const form = new FormData()
      form.set('kind', kind)
      form.set('name', name)
      form.set('source', source)
      if (bytes) form.set('file', bytes)
      if (sound) form.set('sound', new Blob([sound as Uint8Array<ArrayBuffer>], { type: 'audio/wav' }))
      return call('POST', '/files', form)
    },
    removeFile: async (id) => void (await call('DELETE', `/files/${id}`)),
    saveSounds: (change) => call('PATCH', '/sounds', change),
  }
}
export const fileUrl = (file: Pick<FilmFile, 'id' | 'createdAt'>, what: 'picture' | 'sound' = 'picture') =>
  `/api/brand/video/files/${file.id}?v=${Date.parse(file.createdAt)}${what === 'sound' ? '&sound=1' : ''}`
