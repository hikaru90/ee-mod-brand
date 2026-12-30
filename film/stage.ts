import type { Move } from './types'

/**
 * Puts a film's moves on its page. Runs inside the page (the headless browser's, or the preview's frame), so
 * it is one self-contained function: no imports, nothing from outside. Every move becomes a paused animation
 * on the film's clock; showing a moment is setting that clock. Returns how many things each move moves.
 */
export type StageInput = { cuts: { id: string; start: number; end: number; moves: Move[] }[]; beat: number; unit: number }

export function stage({ cuts, beat, unit }: StageInput, doc: Document = document): Record<string, number> {
  const counts: Record<string, number> = {}
  const ms = (s: number) => s * 1000
  const run = (el: Element, frames: Keyframe[], start: number, seconds: number, easing: string, fill: FillMode = 'both') =>
    el.animate(frames, { delay: ms(start), duration: Math.max(1, ms(seconds)), easing, fill }).pause()
  cuts.forEach((cut, index) => {
    const root = doc.querySelector(`[data-cut="${cut.id}"]`)!
    run(root, [{ visibility: 'visible' }, { visibility: 'visible' }], cut.start, cut.end - cut.start, 'linear', index === cuts.length - 1 ? 'forwards' : 'none')
    cut.moves.forEach((move, m) => {
      const all = [...root.querySelectorAll<HTMLElement | SVGElement>(move.target.startsWith('.') ? move.target : `[data-ds="${move.target}"]`)]
      const els = move.nth === undefined ? all : all.slice(move.nth - 1, move.nth)
      counts[`${cut.id}/${m}`] = els.length
      els.forEach((el, i) => {
        const at = cut.start + (move.at + i * move.stagger) * beat
        const seconds = move.for * beat
        const rest = getComputedStyle(el)
        // A transform needs a box; words inside a line get one.
        if ((move.kind === 'rise' || move.kind === 'pop') && rest.display === 'inline') el.style.display = 'inline-block'
        if (el instanceof SVGElement) {
          el.style.transformBox = 'fill-box'
          el.style.transformOrigin = 'center'
        }
        if (move.kind === 'fade') run(el, [{ opacity: 0 }, { opacity: 1 }], at, seconds, 'ease-out')
        else if (move.kind === 'rise') {
          run(el, [{ transform: `translateY(${64 * unit}px)` }, { transform: 'none' }], at, seconds, 'cubic-bezier(.16,1,.3,1)')
          run(el, [{ opacity: 0 }, { opacity: 1 }], at, seconds * 0.5, 'ease-out')
        } else if (move.kind === 'pop') run(el, [{ transform: 'scale(0)' }, { transform: 'scale(1.09)', offset: 0.55 }, { transform: 'none' }], at, seconds, 'cubic-bezier(.3,0,.2,1)')
        else if (move.kind === 'draw') run(el, [{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], at, seconds, 'cubic-bezier(.22,1,.36,1)')
        else if (move.kind === 'wipe') {
          // A marker or a line behind words grows along them; anything else is uncovered from the left.
          const height = rest.backgroundImage === 'none' ? null : rest.backgroundSize.split(' ')[1]
          run(el, height ? [{ backgroundSize: `0% ${height}` }, { backgroundSize: rest.backgroundSize }] : [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], at, seconds, 'cubic-bezier(.22,1,.36,1)')
        } else {
          const letters: HTMLElement[] = []
          const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT)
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
  return counts
}
