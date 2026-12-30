import { editFilm, type FilmOp } from './edit'
import type { Film, StoredFilm } from './types'

/**
 * The cutting desk between a person and the stored film: a step shows at once and is stored a moment later;
 * steps on the same thing (letter after letter in one field) become one. Pure, so it can be tested.
 */

/** What this step replaces when it comes right after itself: a later value of the same thing. Null: it stands alone. */
function sameThing(op: FilmOp): string | null {
  switch (op.do) {
    case 'film':
      return 'film'
    case 'set_cut':
    case 'set_words':
      return `${op.do}/${op.cut}`
    case 'set_move':
      return `${op.do}/${op.cut}/${op.move}`
    case 'set_music':
      return `${op.do}/${op.music}`
    case 'set_cue':
      return `${op.do}/${op.cue}`
    case 'set_bed':
      return op.do
    default:
      return null
  }
}

/** The steps still to store with one more behind them. */
export function queued(waiting: FilmOp[], op: FilmOp): FilmOp[] {
  const last = waiting.at(-1)
  const thing = sameThing(op)
  if (!last || thing === null || sameThing(last) !== thing) return [...waiting, op]
  const both =
    last.do === 'set_words' && op.do === 'set_words'
      ? { ...op, words: { ...last.words, ...op.words } }
      : // One step names only what it changes, so the earlier one's other fields stay.
        ({ ...last, ...op } as FilmOp)
  return [...waiting.slice(0, -1), both]
}

/** The newer of two states of the same film (the page's own save and what others did arrive in any order). */
export const newest = (a: StoredFilm, b: StoredFilm | null): StoredFilm => (b && b.id === a.id && b.version > a.version ? b : a)

/** The film with everything someone did to it, stored or not. `sentOn`: the version the steps on their way were made on. */
export function onDesk(stored: StoredFilm, sent: { on: number; ops: FilmOp[] } | null, waiting: FilmOp[]): Film {
  const ops = [...(sent && stored.version === sent.on ? sent.ops : []), ...waiting]
  if (ops.length === 0) return stored.film
  try {
    return editFilm(stored.film, ops)
  } catch {
    // Someone else changed what a step was about. The stored film is what there is; storing the step says what is wrong.
    return stored.film
  }
}
