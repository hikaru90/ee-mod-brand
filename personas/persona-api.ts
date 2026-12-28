import { brandRequestError } from '../routes/brand/brand-errors'
import type { DraftAsk } from './draft'
import type { Persona, PersonaInput, PersonaPatch } from './types'

/** The Personas page's calls: each one a client of its brand.persona_* tool. */
export type PersonaApi = {
  create(content: PersonaInput): Promise<Persona>
  update(id: string, changes: PersonaPatch): Promise<Persona>
  remove(id: string): Promise<void>
  draft(ask: DraftAsk): Promise<PersonaPatch>
}

export function personaApi(what: string, f: typeof fetch = fetch): PersonaApi {
  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await f(`/api/brand/personas${path}`, { method, headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
    if (!res.ok) throw brandRequestError(res.status, await res.text(), what)
    return (await res.json()) as T
  }
  return {
    create: (content) => call('POST', '', content),
    update: (id, changes) => call('PATCH', `/${id}`, changes),
    remove: async (id) => void (await call('DELETE', `/${id}`)),
    draft: (ask) => call('POST', '/draft', ask),
  }
}
