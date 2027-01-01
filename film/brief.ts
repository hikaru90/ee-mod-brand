import type { Design } from '../design/types'
import { socialFormat } from '../social/types'
import { beatSeconds, placeCuts } from './timeline'
import type { Cut, Film, MoveKind } from './types'

/**
 * A film as the instruction for a video model: the rough film shows where things are and when they move, the
 * scene of each cut says what they really are. Written in code from the film, so the same film gives the same
 * text. English around the company's own words, whatever language those are in: a model reads it, not a person.
 * Client-safe: the page shows it while someone writes.
 */

/** make: the video model makes it. ready: a finished clip or picture stands there. drawn: it stays as designed. */
export type ShotState = 'make' | 'ready' | 'drawn'
export type Shot = { cut: string; number: number; start: number; end: number; seconds: number; state: ShotState; scene: string; prompt: string }
export type Brief = { prompt: string; shots: Shot[]; /** What is still to be said: no cut has a scene, the film has no look. */ missing: ('scene' | 'look')[] }

/** What the finished film shows in this cut; a grey card says it itself. */
export const sceneOf = (cut: Cut): string => ('note' in cut.slide ? cut.slide.note : cut.scene).trim()
const stateOf = (cut: Cut): ShotState => ('file' in cut.slide ? 'ready' : sceneOf(cut) ? 'make' : 'drawn')

const DOES: Record<MoveKind, string> = {
  rise: 'rises into place',
  pop: 'pops up',
  fade: 'fades in',
  draw: 'is drawn',
  wipe: 'is uncovered from left to right',
  type: 'appears letter by letter',
  leave: 'disappears',
  track: 'moves as in the sketch',
}
const s = (seconds: number) => `${seconds.toFixed(1)} s`
/** One line, closed like a sentence. */
const sentence = (text: string) => text.trim().replace(/\s+/g, ' ').replace(/([^.!?…])$/, '$1.')

/** What moves in the sketch, in seconds of its shot. The words are left out: they are laid on afterwards. */
function movement(film: Film, cut: Cut, seconds: number, design: Design): string {
  const beat = beatSeconds(film)
  const lines = cut.moves
    .filter((move) => !move.target.startsWith('.t-') && move.at * beat < seconds)
    .map((move) => `at ${s(move.at * beat)} “${design.parts.find((p) => p.id === move.target)?.name ?? move.target.replace(/^\./, '')}” ${DOES[move.kind]}`)
  return lines.length ? ` Movement in the sketch: ${lines.join('; ')}.` : ''
}

const WORDS = 'No written words, letters, logos or user interface of your own: they are laid on afterwards, so keep the places where the sketch has them calm.'
const SOUND = 'The finished sound is already there (sound/all.wav), every movement lands on it: follow its timing, add no music and no voices.'

export function briefOf(film: Film, design: Design): Brief {
  const { width, height } = socialFormat(film.format)
  const size = `${width} × ${height} pixels`
  const look = film.look.trim()
  const shots = placeCuts(film).map((at): Shot => {
    const cut = film.cuts[at.index]!
    const seconds = at.end - at.start
    const [state, scene] = [stateOf(cut), sceneOf(cut)]
    const shows = `${sentence(scene)}${movement(film, cut, seconds, design)}`
    const prompt =
      state !== 'make'
        ? ''
        : [
            `One shot, ${s(seconds)}, ${size}. rough.mp4 is a moving sketch of it: keep its timing, its composition and its movement, and replace the flat drawing by the real scene. start.jpg and end.jpg are its first and last picture.`,
            `Scene: ${shows}`,
            ...(look ? [`Look: ${sentence(look)}`] : []),
            WORDS,
            SOUND,
          ].join('\n\n')
    return { cut: cut.id, number: at.index + 1, start: at.start, end: at.end, seconds, state, scene, prompt }
  })
  const line = (shot: Shot) => {
    const when = `Shot ${shot.number}, ${s(shot.start)} to ${s(shot.end)}`
    return shot.state === 'make' ? `${when}: ${sentence(shot.scene)}${movement(film, film.cuts[shot.number - 1]!, shot.seconds, design)}` : `${when}: keep it exactly as it is in the rough film.`
  }
  const prompt = [
    `One film, ${s(shots.at(-1)!.end)}, ${size}, ${shots.length === 1 ? '1 shot' : `${shots.length} shots`}. rough-film.mp4 is a moving sketch of it: keep its cuts, its timing, its composition and its movement, and replace the flat drawings and grey cards by the real scenes below.`,
    ...(look ? [`Look of the whole film: ${sentence(look)}`] : []),
    shots.map(line).join('\n'),
    'The same person, place or thing in several shots looks the same in all of them.',
    `In every shot that is not kept: ${WORDS.charAt(0).toLowerCase()}${WORDS.slice(1)}`,
    SOUND,
  ].join('\n\n')
  return { prompt, shots, missing: [...(shots.some((x) => x.state !== 'drawn') ? [] : ['scene' as const]), ...(look ? [] : ['look' as const])] }
}

/** The folder of a shot in the download: in the order of the film. */
export const shotFolder = (shot: Shot) => `shots/${String(shot.number).padStart(2, '0')}-${shot.cut}`
