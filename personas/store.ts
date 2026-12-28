import { randomUUID } from 'node:crypto'
import { and, asc, eq, isNull, sql } from 'drizzle-orm'
import type { BrandDb } from '../context'
import { brandPersonas } from '../schema'
import { PERSONA_RELATIONS, type Persona, type PersonaContent, type PersonaPatch } from './types'

/**
 * The company's personas (migration 0002). Saving merges by field in one statement, so two people
 * editing different cards never undo each other. Deleting archives the row; nothing is lost.
 */
export type PersonaStore = {
  /** Whoever buys first stands first, then by when they were added. */
  list(): Promise<Persona[]>
  create(content: PersonaContent, by: string): Promise<Persona>
  /** null when there is no such persona. */
  update(id: string, patch: PersonaPatch, by: string): Promise<Persona | null>
  /** false when there is no such persona. */
  archive(id: string, by: string): Promise<boolean>
}

const inOrder = (rows: Persona[]): Persona[] => [...rows].sort((a, b) => PERSONA_RELATIONS.indexOf(a.relation) - PERSONA_RELATIONS.indexOf(b.relation))

export class InMemoryPersonaStore implements PersonaStore {
  private rows: Persona[] = []
  async list(): Promise<Persona[]> {
    return inOrder(structuredClone(this.rows))
  }
  async create(content: PersonaContent): Promise<Persona> {
    const at = new Date().toISOString()
    const row = { ...structuredClone(content), id: randomUUID(), createdAt: at, updatedAt: at }
    this.rows.push(row)
    return structuredClone(row)
  }
  async update(id: string, patch: PersonaPatch): Promise<Persona | null> {
    const at = this.rows.findIndex((r) => r.id === id)
    if (at < 0) return null
    this.rows[at] = { ...this.rows[at]!, ...structuredClone(patch), updatedAt: new Date().toISOString() }
    return structuredClone(this.rows[at]!)
  }
  async archive(id: string): Promise<boolean> {
    const before = this.rows.length
    this.rows = this.rows.filter((r) => r.id !== id)
    return this.rows.length < before
  }
}

type Row = typeof brandPersonas.$inferSelect
const personaOf = (row: Row): Persona => ({ ...row.content, id: row.id, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() })

export class DbPersonaStore implements PersonaStore {
  constructor(private readonly db: () => Promise<BrandDb>) {}

  async list(): Promise<Persona[]> {
    const db = await this.db()
    const rows = await db.select().from(brandPersonas).where(isNull(brandPersonas.archivedAt)).orderBy(asc(brandPersonas.createdAt), asc(brandPersonas.id))
    return inOrder(rows.map(personaOf))
  }

  async create(content: PersonaContent, by: string): Promise<Persona> {
    const db = await this.db()
    const [row] = await db.insert(brandPersonas).values({ content, createdBy: by, updatedBy: by }).returning()
    return personaOf(row!)
  }

  async update(id: string, patch: PersonaPatch, by: string): Promise<Persona | null> {
    const db = await this.db()
    const [row] = await db
      .update(brandPersonas)
      .set({ content: sql`${brandPersonas.content} || ${JSON.stringify(patch)}::jsonb`, updatedAt: sql`now()`, updatedBy: by })
      .where(and(eq(brandPersonas.id, id), isNull(brandPersonas.archivedAt)))
      .returning()
    return row ? personaOf(row) : null
  }

  async archive(id: string, by: string): Promise<boolean> {
    const db = await this.db()
    const rows = await db
      .update(brandPersonas)
      .set({ archivedAt: sql`now()`, updatedBy: by })
      .where(and(eq(brandPersonas.id, id), isNull(brandPersonas.archivedAt)))
      .returning({ id: brandPersonas.id })
    return rows.length > 0
  }
}
