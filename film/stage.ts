import type { Move } from './types'

/**
 * Puts a film's moves on its page and shows a moment of it. Both run inside the page (the headless browser's)
 * or on the preview's frame, so each is one self-contained function: no imports, nothing from outside. Every
 * move becomes a paused animation on the film's clock; showing a moment is setting that clock.
 */
export type StageInput = { cuts: { id: string; start: number; end: number; moves: Move[]; drift: 'none' | 'in' | 'out' }[]; beat: number; unit: number }
type Staged = Document & { filmMoves?: Animation[] }

/** Returns how many things each move moves (`<cut>/<number of the move>`). */
export function stage({ cuts, beat, unit }: StageInput, doc: Document = document): Record<string, number> {
  const counts: Record<string, number> = {}
  const view = doc.defaultView!
  const moves: Animation[] = []
  const ms = (s: number) => s * 1000
  const run = (el: Element, frames: Keyframe[], start: number, seconds: number, easing: string, fill: FillMode = 'both') => {
    const animation = el.animate(frames, { delay: ms(start), duration: Math.max(1, ms(seconds)), easing, fill })
    animation.pause()
    moves.push(animation)
  }
  cuts.forEach((cut, index) => {
    const root = doc.querySelector(`[data-cut="${cut.id}"]`)!
    run(root, [{ visibility: 'visible' }, { visibility: 'visible' }], cut.start, cut.end - cut.start, 'linear', index === cuts.length - 1 ? 'forwards' : 'none')
    const file = root.querySelector('.film-file')
    if (file && cut.drift !== 'none') {
      const [near, far] = [{ transform: 'scale(1.1)' }, { transform: 'scale(1)' }]
      run(file, cut.drift === 'in' ? [far, near] : [near, far], cut.start, cut.end - cut.start, 'linear')
    }
    cut.moves.forEach((move, m) => {
      const all = [...root.querySelectorAll<HTMLElement | SVGElement>(move.target.startsWith('.') ? move.target : `[data-ds="${move.target}"]`)]
      const els = move.nth === undefined ? all : all.slice(move.nth - 1, move.nth)
      counts[`${cut.id}/${m}`] = els.length
      els.forEach((el, i) => {
        const at = cut.start + (move.at + i * move.stagger) * beat
        const seconds = move.for * beat
        const rest = view.getComputedStyle(el)
        // Words that run over several lines are no box: a marker or a line through them grows along them, others appear.
        const flows = rest.display === 'inline' && el.getClientRects().length > 1 && (move.kind === 'rise' || move.kind === 'pop')
        const kind = !flows ? move.kind : rest.backgroundImage === 'none' ? 'fade' : 'wipe'
        // A transform needs a box; words inside a line get one.
        if ((kind === 'rise' || kind === 'pop' || kind === 'track') && rest.display === 'inline') el.style.display = 'inline-block'
        if (el instanceof (view as unknown as typeof globalThis).SVGElement) {
          el.style.transformBox = 'fill-box'
          el.style.transformOrigin = 'center'
        }
        if (kind === 'fade') run(el, [{ opacity: 0 }, { opacity: 1 }], at, seconds, 'ease-out')
        else if (kind === 'leave') run(el, [{ opacity: 1 }, { opacity: 0 }], at, seconds, 'ease-in', 'forwards')
        else if (kind === 'rise') {
          run(el, [{ transform: `translateY(${64 * unit}px)` }, { transform: 'none' }], at, seconds, 'cubic-bezier(.16,1,.3,1)')
          run(el, [{ opacity: 0 }, { opacity: 1 }], at, seconds * 0.5, 'ease-out')
        } else if (kind === 'pop') run(el, [{ transform: 'scale(0)' }, { transform: 'scale(1.09)', offset: 0.55 }, { transform: 'none' }], at, seconds, 'cubic-bezier(.3,0,.2,1)')
        else if (kind === 'track') {
          const frames = [...(move.frames ?? [])].sort((a, b) => a.at - b.at)
          // The first and last stop hold to the ends, so a movement never starts from nowhere.
          const ends = [{ ...frames[0]!, at: 0 }, ...frames.filter((f) => f.at > 0 && f.at < 1), { ...frames[frames.length - 1]!, at: 1 }]
          run(el, ends.map((f) => ({ offset: f.at, opacity: f.opacity, transform: `translate(${f.x * unit}px,${f.y * unit}px) rotate(${f.rotate}deg) scale(${f.scale})`, easing: 'cubic-bezier(.45,0,.2,1)' })), at, seconds, 'linear')
        } else if (kind === 'draw') {
          // Any line can be drawn: its length counts as one.
          if (!el.hasAttribute('pathLength')) el.setAttribute('pathLength', '1')
          run(el, [{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], at, seconds, 'cubic-bezier(.22,1,.36,1)')
        } else if (kind === 'wipe') {
          // A marker or a line behind words grows along them; anything else is uncovered from the left.
          const height = rest.backgroundImage === 'none' ? null : rest.backgroundSize.split(' ')[1]
          run(el, height ? [{ backgroundSize: `0% ${height}` }, { backgroundSize: rest.backgroundSize }] : [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], at, seconds, 'cubic-bezier(.22,1,.36,1)')
        } else {
          const letters: HTMLElement[] = []
          const walker = doc.createTreeWalker(el, 4 /* text */)
          const texts: Text[] = []
          while (walker.nextNode()) texts.push(walker.currentNode as Text)
          for (const text of texts) {
            const parts = [...text.data].map((c) => {
              const span = doc.createElement('span')
              span.textContent = c
              if (c.trim()) letters.push(span)
              return span
            })
            text.replaceWith(...parts)
          }
          counts[`${cut.id}/${m}`] = letters.length
          letters.forEach((letter, n) => run(letter, [{ opacity: 0 }, { opacity: 1 }], at + (n * seconds) / letters.length, 0.001, 'linear'))
        }
      })
    })
  })
  ;(doc as Staged).filmMoves = moves
  return counts
}

/** Sets the film's clock and waits until every clip on screen shows its frame of that moment. */
export async function showMoment(ms: number, doc: Document = document): Promise<void> {
  for (const move of (doc as Staged).filmMoves ?? []) move.currentTime = ms
  const seconds = ms / 1000
  const waits: Promise<void>[] = []
  for (const clip of doc.querySelectorAll<HTMLVideoElement>('video[data-from]')) {
    const start = Number(clip.dataset.start)
    if (seconds < start - 0.001 || seconds >= Number(clip.dataset.end) || clip.error) continue
    if (clip.readyState === 0) {
      await new Promise<void>((done) => {
        clip.addEventListener('loadedmetadata', () => done(), { once: true })
        clip.addEventListener('error', () => done(), { once: true })
      })
      if (clip.error) continue
    }
    // A hair into the frame, so rounding never lands on the one before; past its end a clip holds its last frame.
    const at = Math.max(0, Math.min(Number(clip.dataset.from) + seconds - start + 0.004, clip.duration - 0.04))
    if (Math.abs(clip.currentTime - at) < 0.0005 && !clip.seeking && clip.readyState >= 2) continue
    waits.push(
      new Promise<void>((done) => {
        clip.addEventListener('seeked', () => done(), { once: true })
        clip.addEventListener('error', () => done(), { once: true })
        clip.currentTime = at
      }),
    )
  }
  await Promise.all(waits)
}

/**
 * The same clock while the film plays in a person's browser: clips run by themselves, which is smooth, and are
 * put right when they drift. `playing: false` stops them.
 */
export function rollMoment(ms: number, doc: Document, playing: boolean): void {
  for (const move of (doc as Staged).filmMoves ?? []) move.currentTime = ms
  const seconds = ms / 1000
  for (const clip of doc.querySelectorAll<HTMLVideoElement>('video[data-from]')) {
    const start = Number(clip.dataset.start)
    const on = playing && seconds >= start && seconds < Number(clip.dataset.end)
    if (!on) {
      if (!clip.paused) clip.pause()
      continue
    }
    const at = Number(clip.dataset.from) + seconds - start
    if (clip.readyState === 0 || at >= clip.duration) continue
    if (clip.paused || Math.abs(clip.currentTime - at) > 0.2) clip.currentTime = at
    if (clip.paused)
      clip.play().catch((err: unknown) => {
        // Stopped before it began: the person paused or jumped away.
        if (!(err instanceof Error) || err.name !== 'AbortError') console.error('[brand] a clip does not play in the preview', err)
      })
  }
}
