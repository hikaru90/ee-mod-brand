/**
 * What is on a designed piece, read in the browser that drew it (render.ts passes this function into the
 * page, so it uses nothing from outside itself). Facts only; check.ts holds them against the design system.
 */

export type MeasureInput = {
  colors: { id: string; value: string }[]
  /** Families the design system draws with. */
  families: string[]
  /** Finished markup of the parts that bring colours of their own: only the real part gets away with them. */
  ownColorParts: { id: string; html: string }[]
}

export type PieceFacts = {
  /** Every painted colour, with the part it is in (null = outside every part). */
  paint: { color: string | null; css: string; part: string | null; what: 'text' | 'background' | 'line' | 'shape'; group: number; words: string }[]
  text: { words: string; family: string; size: number; part: string | null; outside: boolean }[]
  /** Parts on the piece. */
  parts: string[]
  /** All visible words, one line per text. */
  words: string
  /** Families that did not load. */
  missingFonts: string[]
  /** Pictures that did not load. */
  missingImages: number
  /** What the page asked for and did not get. */
  refused: string[]
}

export async function measure(input: MeasureInput): Promise<PieceFacts> {
  const root = document.querySelector<HTMLElement>('.canvas')
  if (!root) throw new Error('the piece has no canvas')
  const box = root.getBoundingClientRect()

  // Any CSS colour as the pixel it paints, so #ffc800 and its oklch are the same colour.
  const pen = document.createElement('canvas')
  pen.width = pen.height = 1
  const ctx = pen.getContext('2d', { willReadFrequently: true })!
  const cache = new Map<string, [number, number, number, number]>()
  const pixel = (css: string): [number, number, number, number] => {
    const hit = cache.get(css)
    if (hit) return hit
    ctx.clearRect(0, 0, 1, 1)
    ctx.fillStyle = '#000'
    ctx.fillStyle = css
    ctx.fillRect(0, 0, 1, 1)
    const d = ctx.getImageData(0, 0, 1, 1).data
    const out: [number, number, number, number] = [d[0]!, d[1]!, d[2]!, d[3]!]
    cache.set(css, out)
    return out
  }
  const near = (a: number[], b: number[]) => Math.abs(a[0]! - b[0]!) <= 2 && Math.abs(a[1]! - b[1]!) <= 2 && Math.abs(a[2]! - b[2]!) <= 2
  /** Every colour in a computed value (a gradient's stops, too). */
  const colorsIn = (css: string) => css.match(/(?:rgba?|hsla?|oklch|oklab|lab|lch|color|color-mix)\((?:[^()]|\([^()]*\))*\)|#[0-9a-f]{3,8}\b/gi) ?? []

  const probe = document.createElement('div')
  root.appendChild(probe)
  const known = input.colors.map((c) => {
    probe.style.background = ''
    probe.style.background = c.value
    const s = getComputedStyle(probe)
    return { id: c.id, gradient: s.backgroundImage === 'none' ? null : s.backgroundImage, rgb: s.backgroundImage === 'none' ? pixel(s.backgroundColor) : null }
  })
  probe.remove()
  const flat = (css: string): string | null => {
    const p = pixel(css)
    return known.find((k) => k.rgb && near(k.rgb, p))?.id ?? null
  }

  const real = new Map(
    input.ownColorParts.map((p) => {
      const t = document.createElement('div')
      t.innerHTML = p.html
      return [p.id, t.firstElementChild] as const
    }),
  )
  const partOf = (el: Element): string | null => el.closest('[data-ds]')?.getAttribute('data-ds') ?? null
  const inOwnColors = (el: Element): boolean => {
    for (let at: Element | null = el; at && root.contains(at); at = at.parentElement) {
      const id = at.getAttribute('data-ds')
      const original = id ? real.get(id) : null
      if (original && at.isEqualNode(original)) return true
    }
    return false
  }
  const wordsOf = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)
  const visible = (el: Element, s: CSSStyleDeclaration) => s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0 && el.getClientRects().length > 0

  const facts: PieceFacts = { paint: [], text: [], parts: [], words: '', missingFonts: [], missingImages: 0, refused: [] }
  const lines: string[] = []
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT)
  let group = 0
  for (let node: Node | null = root; node; node = walk.nextNode()) {
    const el = node as Element
    const s = getComputedStyle(el)
    if (!visible(el, s)) continue
    group += 1
    const part = partOf(el)
    const own = inOwnColors(el)
    const add = (color: string | null, css: string, what: PieceFacts['paint'][number]['what']) => {
      if (!own) facts.paint.push({ color, css, part, what, group, words: wordsOf(el) })
    }
    const direct = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent!.trim())
    if (direct.length > 0) {
      const words = direct.map((n) => n.textContent!.replace(/\s+/g, ' ').trim()).join(' ')
      const range = document.createRange()
      const outside = direct.some((n) => {
        range.selectNodeContents(n)
        return [...range.getClientRects()].some((r) => r.left < box.left - 1 || r.top < box.top - 1 || r.right > box.right + 1 || r.bottom > box.bottom + 1)
      })
      const svgText = el.namespaceURI === 'http://www.w3.org/2000/svg'
      const scale = svgText ? ((el as SVGGraphicsElement).getScreenCTM()?.a ?? 1) : 1
      facts.text.push({ words: words.slice(0, 120), family: (s.fontFamily.split(',')[0] ?? '').trim().replace(/^["']|["']$/g, ''), size: parseFloat(s.fontSize) * scale, part, outside })
      add(flat(svgText ? s.fill : s.color), svgText ? s.fill : s.color, 'text')
      lines.push(words)
    }
    if (el instanceof SVGElement && !(el instanceof SVGSVGElement) && /^(path|rect|circle|ellipse|line|polyline|polygon)$/.test(el.tagName)) {
      for (const [value, width] of [[s.fill, 1], [s.stroke, parseFloat(s.strokeWidth)]] as const) {
        if (value === 'none' || !width || value.startsWith('url(')) continue
        if (pixel(value)[3] > 0) add(flat(value), value, 'shape')
      }
      continue
    }
    if (pixel(s.backgroundColor)[3] > 0) add(flat(s.backgroundColor), s.backgroundColor, 'background')
    if (s.backgroundImage !== 'none') {
      const whole = known.find((k) => k.gradient === s.backgroundImage)
      const stops = [...new Set(colorsIn(s.backgroundImage))].filter((c) => pixel(c)[3] > 0)
      if (whole) add(whole.id, s.backgroundImage, 'background')
      // One colour painted as an image (a marker) is that colour; a real gradient has to be one of ours.
      else if (stops.length === 1) add(flat(stops[0]!), stops[0]!, 'background')
      else if (stops.length > 1) add(null, s.backgroundImage.slice(0, 120), 'background')
    }
    for (const side of ['Top', 'Right', 'Bottom', 'Left'] as const) {
      if (parseFloat(s[`border${side}Width`]) > 0 && s[`border${side}Style`] !== 'none' && pixel(s[`border${side}Color`])[3] > 0) {
        add(flat(s[`border${side}Color`]), s[`border${side}Color`], 'line')
        break
      }
    }
  }
  facts.parts = [...new Set([...root.querySelectorAll('[data-ds]')].map((el) => el.getAttribute('data-ds')!))]
  facts.words = lines.join('\n')
  facts.missingImages = [...root.querySelectorAll('img')].filter((i) => !i.complete || i.naturalWidth === 0).length
  // Only the typefaces this piece is really set in: one it doesn't use can't make it wrong.
  for (const family of input.families.filter((f) => facts.text.some((t) => t.family === f))) {
    const faces = await document.fonts.load(`16px "${family}"`).catch(() => [])
    if (faces.length === 0) facts.missingFonts.push(family)
  }
  return facts
}
