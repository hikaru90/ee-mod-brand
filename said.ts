import type { Locale, ToolDescriptor } from 'eigen-sdk/official'
import { toolLocale } from 'eigen-sdk/official'
import { BrowserUnavailableError } from 'eigen-sdk/official/browser-errors'
import { brandServerMessages as m, type BrandServerKey } from './server-messages'

/**
 * Server text in the reader's language (coreApi 1.12.0). Brand's errors are thrown deep in its
 * domain code, where nobody knows who reads them: they carry what they say (`Said`: a catalog key
 * and its params), their `message` is the English sentence (logs, specs), and the boundary that
 * knows the reader (a tool call: `localizedTools`; a route: `localizeError` with readerLocale)
 * rewrites `message` into the reader's language. Classes and codes stay as they are.
 */

/** A param: a value, or one per language (a step's title, a joined list of them). */
export type SaidParam = string | number | Record<Locale, string>
export type Said = { key: BrandServerKey; params?: Record<string, SaidParam> }

export const said = (key: BrandServerKey, params?: Record<string, SaidParam>): Said => ({ key, ...(params ? { params } : {}) })

/** The sentence in one language. */
export function say(s: Said, locale: Locale): string {
  const params = s.params
    ? Object.fromEntries(Object.entries(s.params).map(([k, v]) => [k, typeof v === 'object' ? v[locale] : v]))
    : undefined
  return m.t(s.key, locale, params)
}

/** An error constructor's message: English text as is, or what a `Said` says in English. */
export function englishOf(message: string | Said): string {
  return typeof message === 'string' ? message : say(message, 'en')
}

/** Marks an error with what it says, so a boundary can word it for its reader. */
export function carry<E extends Error>(err: E, message: string | Said): E {
  if (typeof message !== 'string') (err as E & { said?: Said }).said = message
  return err
}

export function saidOf(err: unknown): Said | null {
  if (!(err instanceof Error)) return null
  if (err instanceof BrowserUnavailableError) return { key: 'brand_browser_unavailable' }
  return (err as Error & { said?: Said }).said ?? null
}

/** The same error, its message in the reader's language when it carries what it says. */
export function localizeError<T>(err: T, locale: Locale): T {
  const s = saidOf(err)
  if (s) (err as Error).message = say(s, locale)
  return err
}

/** Brand's tools with their refusals in the caller's language (a person's own, else the company's). */
export function localizedTools(tools: ToolDescriptor[]): ToolDescriptor[] {
  return tools.map((t) => ({
    ...t,
    handler: async (ctx, input) => {
      try {
        return await t.handler(ctx, input)
      } catch (err) {
        if (saidOf(err)) throw localizeError(err, await toolLocale(ctx))
        throw err
      }
    },
  }))
}

/** An error made from the English sentence that carries what it says (a toolError, say). */
export function saying<E extends Error>(make: (english: string) => E, s: Said): E {
  return carry(make(say(s, 'en')), s)
}
