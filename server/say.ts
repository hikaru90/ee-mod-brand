import { readerLocale, type ReaderRequestEvent } from 'eigen-sdk/official'
import { localizeError, type SaidParam, say, said } from '../said'
import type { BrandServerKey } from '../server-messages'

/** A sentence of brand's server catalog in the language of the request's reader (coreApi 1.12.0). */
export async function tr(reader: ReaderRequestEvent, key: BrandServerKey, params?: Record<string, SaidParam>): Promise<string> {
  return say(said(key, params), await readerLocale(reader))
}

/** A brand error worded for the request's reader (when it carries what it says; else as it is). */
export async function forReader<T>(reader: ReaderRequestEvent, err: T): Promise<T> {
  return localizeError(err, await readerLocale(reader))
}
