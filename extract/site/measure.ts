import type { MeasuredBox, MeasuredButton, MeasuredColor, MeasuredSection, MeasuredText, SiteMeasure, Snippet } from './types'

/**
 * What a website paints, read in the browser that shows it (capture.ts passes this function into the page, so
 * it uses nothing from outside itself). Facts only: exact colours with their area, text styles, buttons, boxes
 * rebuilt as markup. What each of them is for is decided later (decide.ts).
 */
export function measureSite(): Omit<SiteMeasure, 'title' | 'logo'> & { logo: { snippet: Snippet | null; height: number } | null } {
  type Px = [number, number, number, number]
  const pen = document.createElement('canvas')
  pen.width = pen.height = 1
  const ctx = pen.getContext('2d', { willReadFrequently: true })!
  const cache = new Map<string, Px>()
  const pixel = (css: string): Px => {
    const hit = cache.get(css)
    if (hit) return hit
    ctx.clearRect(0, 0, 1, 1)
    ctx.fillStyle = '#0000'
    ctx.fillStyle = css
    ctx.fillRect(0, 0, 1, 1)
    const d = ctx.getImageData(0, 0, 1, 1).data
    const out: Px = [d[0]!, d[1]!, d[2]!, d[3]!]
    cache.set(css, out)
    return out
  }
  const hexOf = (css: string) => `#${pixel(css).slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('')}`
  const alphaOf = (css: string) => pixel(css)[3] / 255
  const num = (v: string) => parseFloat(v) || 0
  const round = (n: number, d = 2) => Number(n.toFixed(d))
  const isSvg = (el: Element) => el.namespaceURI === 'http://www.w3.org/2000/svg'
  const words = (el: Element, max = 90) => ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
  const familyOf = (s: CSSStyleDeclaration) => (s.fontFamily.split(',')[0] ?? '').trim().replace(/^["']|["']$/g, '')
  const pageWidth = document.documentElement.clientWidth

  const styles = new Map<Element, CSSStyleDeclaration>()
  const styleOf = (el: Element) => {
    let s = styles.get(el)
    if (!s) styles.set(el, (s = getComputedStyle(el)))
    return s
  }
  const monoCache = new Map<string, boolean>()
  /** The typeface gives every letter the same width. */
  const isMono = (s: CSSStyleDeclaration) => {
    let known = monoCache.get(s.fontFamily)
    if (known === undefined) {
      ctx.font = `40px ${s.fontFamily}`
      known = Math.abs(ctx.measureText('iiii').width - ctx.measureText('MMMM').width) < 1
      monoCache.set(s.fontFamily, known)
    }
    return known
  }
  const shown = (el: Element) => {
    const s = styleOf(el)
    const r = el.getBoundingClientRect()
    // An element without a box of its own (display: contents) shows through its children.
    if (s.display === 'contents') return s.visibility !== 'hidden'
    return s.display !== 'none' && s.visibility !== 'hidden' && num(s.opacity) > 0.05 && r.width >= 3 && r.height >= 3
  }
  /** A page's own chrome that floats over it (cookie notes, chat bubbles) is not its look. */
  const floats = (el: Element) => {
    for (let at: Element | null = el; at; at = at.parentElement) if (styleOf(at).position === 'fixed' && !at.closest('header, nav')) return true
    return false
  }
  /** Inside an area the page itself declares a picture: a product demo, an illustration. */
  const inPicture = (el: Element) => {
    const area = (isSvg(el) ? el.closest('svg')?.parentElement : el)?.closest('[aria-hidden="true"], [role="img"], figure, [inert]')
    if (!area) return false
    const r = area.getBoundingClientRect()
    return r.width >= 160 && r.height >= 100
  }
  const directText = (el: Element) => [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent!.trim()).map((n) => n.textContent!.replace(/\s+/g, ' ').trim()).join(' ')
  const gradientOf = (s: CSSStyleDeclaration) => (s.backgroundImage.includes('gradient(') && !s.backgroundImage.includes('url(') ? s.backgroundImage.split(/,\s*none$/)[0]!.trim() : null)
  const opaque = (s: CSSStyleDeclaration) => alphaOf(s.backgroundColor) > 0.9
  /** The colour behind an element. */
  const ground = (el: Element | null): string => {
    for (let at = el; at; at = at.parentElement) if (opaque(styleOf(at))) return hexOf(styleOf(at).backgroundColor)
    return '#ffffff'
  }
  const background = ground(document.body)
  const all = [...document.body.querySelectorAll('*')].filter((el) => !['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(el.tagName) && shown(el) && !floats(el))

  // ── Colours and text styles ───────────────────────────────────────────────
  const colors = new Map<string, MeasuredColor>()
  const paint = (hex: string, el: Element, area: number, letters: number) => {
    let c = colors.get(hex)
    if (!c) colors.set(hex, (c = { hex, area: 0, places: 0, letters: 0, inPictures: 0, samples: [] }))
    if (inPicture(el)) {
      c.inPictures += 1
      return
    }
    c.area += Math.round(area)
    c.places += 1
    c.letters += letters
    const w = words(el, 40)
    if (w && c.samples.length < 4 && !c.samples.includes(w)) c.samples.push(w)
  }
  const texts = new Map<string, MeasuredText>()
  const lines = new Map<string, number>()
  const strokes = new Map<number, number>()
  for (const el of all) {
    const s = styleOf(el)
    const r = el.getBoundingClientRect()
    if (isSvg(el)) {
      if (el.tagName === 'svg' && r.width <= 64) {
        const shape = el.querySelector('use, path, circle, rect, line, polyline')
        const own = shape ? styleOf(shape) : s
        const box = (el as SVGSVGElement).viewBox.baseVal
        const width = num(own.strokeWidth) * (box?.width ? r.width / box.width : 1)
        if (own.stroke !== 'none' && width > 0) strokes.set(round(width, 1), (strokes.get(round(width, 1)) ?? 0) + 1)
      }
      continue
    }
    if (opaque(s)) paint(hexOf(s.backgroundColor), el, r.width * r.height, 0)
    for (const side of ['Top', 'Bottom'] as const) {
      if (num(s[`border${side}Width`]) > 0 && s[`border${side}Style`] === 'solid' && alphaOf(s[`border${side}Color`]) > 0.02 && r.width > 200 && !inPicture(el)) {
        const key = `${s[`border${side}Color`]}|${s[`border${side}Width`]}`
        lines.set(key, (lines.get(key) ?? 0) + r.width)
      }
    }
    const text = directText(el)
    if (!text) continue
    if (alphaOf(s.color) > 0.95) paint(hexOf(s.color), el, 0, text.length)
    if (inPicture(el)) continue
    const heading = el.closest('h1, h2, h3')
    const level = heading ? Number(heading.tagName[1]) : 0
    const size = num(s.fontSize)
    const key = [familyOf(s), size, s.fontWeight, s.letterSpacing, s.textTransform, s.color, level].join('|')
    const t = texts.get(key)
    if (t) t.letters += text.length
    else
      texts.set(key, {
        family: familyOf(s),
        generic: s.fontFamily.split(',').map((f) => f.trim()).filter((f) => /^(serif|sans-serif|monospace|cursive)$/.test(f)).at(-1) ?? null,
        mono: isMono(s),
        size: round(size, 1),
        weight: num(s.fontWeight) || 400,
        line: round(num(s.lineHeight) / size || 1.3),
        tracking: round(num(s.letterSpacing) / size, 3),
        caps: s.textTransform === 'uppercase',
        letters: text.length,
        heading: level,
        color: hexOf(s.color),
        alpha: round(alphaOf(s.color)),
        sample: text.slice(0, 60),
      })
  }

  // ── Markup of a piece of the page, to use again ───────────────────────────
  const SCALED = /(-?[\d.]+)px/g
  const units = (v: string) => v.replace(SCALED, (_a, n: string) => (Number(n) === 0 ? '0' : Math.abs(Number(n)) >= 400 ? `${n}px` : `calc(${round(Number(n), 1)} * var(--k))`))
  const SHAPES = 'path, rect, circle, ellipse, line, polyline, polygon'

  function drawing(svg: SVGSVGElement, color: string): { html: string; colors: string[] } | null {
    if (svg.querySelector('image, foreignObject, script, animate, animateTransform')) return null
    const copy = svg.cloneNode(true) as SVGSVGElement
    const found = new Set<string>()
    const live = [...svg.querySelectorAll(`use, ${SHAPES}`)]
    const cloned = [...copy.querySelectorAll(`use, ${SHAPES}`)]
    const own = (from: Element, to: Element) => {
      const s = styleOf(from)
      const put = (name: 'fill' | 'stroke', value: string) => {
        if (value === 'none' || value.startsWith('url(')) return to.setAttribute(name, value === 'none' ? 'none' : (from.getAttribute(name) ?? 'none'))
        const hex = hexOf(value)
        if (hex === color) to.setAttribute(name, 'currentColor')
        else {
          to.setAttribute(name, hex)
          found.add(hex)
        }
      }
      put('fill', s.fill)
      put('stroke', s.stroke)
      if (s.stroke !== 'none') {
        to.setAttribute('stroke-width', String(num(s.strokeWidth)))
        to.setAttribute('stroke-linecap', s.strokeLinecap)
        to.setAttribute('stroke-linejoin', s.strokeLinejoin)
      }
    }
    let box = svg.getAttribute('viewBox')
    for (const [i, from] of live.entries()) {
      const to = cloned[i]!
      const hidden = !from.closest('defs, clipPath, mask') && (styleOf(from).display === 'none' || (from.tagName !== 'use' && from.getClientRects().length === 0))
      if (hidden) {
        to.remove()
        continue
      }
      if (from.tagName !== 'use') {
        own(from, to)
        continue
      }
      const target = document.getElementById((from.getAttribute('href') ?? from.getAttribute('xlink:href') ?? '').replace(/^#/, ''))
      if (!target) return null
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g')
      own(from, g)
      if (target.tagName === 'symbol') box ??= target.getAttribute('viewBox')
      g.innerHTML = target.tagName === 'symbol' ? target.innerHTML : target.outerHTML
      to.replaceWith(g)
    }
    // Ids stay usable when the same drawing is on a piece twice; nothing else of the page's comes along.
    for (const el of [copy, ...copy.querySelectorAll('*')]) {
      for (const a of [...el.attributes]) if (/^(class|style|on.*|data-.*|aria-.*|role|focusable|pathLength)$/i.test(a.name)) el.removeAttribute(a.name)
      if (el.tagName === 'style' || el.tagName === 'title' || el.tagName === 'desc') el.remove()
    }
    const r = svg.getBoundingClientRect()
    if (!box) box = `0 0 ${round(r.width)} ${round(r.height)}`
    copy.setAttribute('viewBox', box)
    copy.removeAttribute('width')
    copy.removeAttribute('height')
    copy.setAttribute('aria-hidden', 'true')
    const html = copy.outerHTML.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ')
    return { html, colors: [...found] }
  }

  function snippet(root: Element, opts: { textAsIs?: boolean; keep?: Element[] } = {}): Snippet | null {
    const rules: string[] = []
    const slots: string[] = []
    const icons: string[] = []
    const used = new Set<string>()
    let fits = true
    const rule = (css: string) => {
      const at = rules.indexOf(css)
      return `s${at >= 0 ? at : rules.push(css) - 1}`
    }
    const escape = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/[{}]/g, '')
    const flat = (css: string) => {
      const hex = hexOf(css)
      used.add(hex)
      const a = alphaOf(css)
      return a > 0.995 ? hex : `color-mix(in srgb, ${hex} ${Math.round(a * 100)}%, transparent)`
    }

    const css = (el: Element, s: CSSStyleDeclaration, parent: CSSStyleDeclaration | null): string => {
      const out: string[] = []
      const add = (k: string, v: string) => out.push(`${k}:${v}`)
      const isRoot = parent === null
      const inFlex = !!parent && /flex|grid/.test(parent.display)
      add('display', isRoot && s.display.startsWith('inline') && !s.display.includes('flex') ? 'inline-block' : s.display === 'list-item' ? 'block' : s.display)
      if (/flex/.test(s.display)) {
        if (s.flexDirection !== 'row') add('flex-direction', s.flexDirection)
        if (s.flexWrap !== 'nowrap') add('flex-wrap', s.flexWrap)
      }
      if (/grid/.test(s.display)) {
        const cols = s.gridTemplateColumns.split(' ').map(num).filter((n) => n > 0)
        if (cols.length > 1) add('grid-template-columns', cols.map((c) => (c < 64 ? units(`${c}px`) : `minmax(0,${round(c, 0)}fr)`)).join(' '))
        // An uneven grid keeps the page's first rows; text decides their height.
      }
      if (/flex|grid/.test(s.display)) {
        if (!/normal|stretch/.test(s.alignItems)) add('align-items', s.alignItems)
        if (!/normal|flex-start|^start/.test(s.justifyContent)) add('justify-content', s.justifyContent)
        if (num(s.rowGap) || num(s.columnGap)) add('gap', units(`${num(s.rowGap)}px ${num(s.columnGap)}px`))
      }
      if (inFlex && !isRoot) {
        if (s.flexGrow !== '0') add('flex-grow', s.flexGrow)
        if (s.flexShrink === '0') add('flex-shrink', '0')
        if (/grid/.test(parent.display) && s.gridColumnStart !== 'auto') add('grid-column', `${s.gridColumnStart} / ${s.gridColumnEnd}`)
        if (/grid/.test(parent.display) && s.gridRowStart !== 'auto') add('grid-row', `${s.gridRowStart} / ${s.gridRowEnd}`)
        if (!/auto|normal/.test(s.alignSelf)) add('align-self', s.alignSelf)
      }
      if (s.position === 'absolute' && !isRoot) {
        add('position', 'absolute')
        const r = el.getBoundingClientRect()
        const p = (el as HTMLElement).offsetParent?.getBoundingClientRect() ?? r
        if (r.left - p.left <= p.right - r.right) add('left', units(`${round(r.left - p.left)}px`))
        else add('right', units(`${round(p.right - r.right)}px`))
        if (r.top - p.top <= p.bottom - r.bottom) add('top', units(`${round(r.top - p.top)}px`))
        else add('bottom', units(`${round(p.bottom - r.bottom)}px`))
      } else if (isRoot || s.position === 'relative') add('position', 'relative')
      // A box that hangs from the page's top edge starts its words lower there; on its own it doesn't.
      const hangs = isRoot && num(s.borderTopLeftRadius) === 0 && num(s.borderBottomLeftRadius) > 0 && num(s.paddingTop) > num(s.paddingBottom)
      const pad = [hangs ? s.paddingBottom : s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft]
      if (pad.some((v) => num(v))) add('padding', units(pad.join(' ')))
      if (!isRoot) {
        const margin = [s.marginTop, s.marginRight, s.marginBottom, s.marginLeft]
        if (margin.some((v) => num(v))) add('margin', units(margin.join(' ')))
      }
      const corners = [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius].map((v) => v.split(' ')[0]!)
      if (corners.some((v) => num(v))) {
        // A box that hangs from the page's edge has square corners there; on its own it is round all over.
        const full = isRoot ? corners.map(() => `${Math.max(...corners.map(num))}px`) : corners
        add('border-radius', units(new Set(full).size === 1 ? full[0]! : full.join(' ')))
      }
      for (const side of ['Top', 'Right', 'Bottom', 'Left'] as const) {
        if (num(s[`border${side}Width`]) > 0 && s[`border${side}Style`] !== 'none' && alphaOf(s[`border${side}Color`]) > 0.02)
          add(`border-${side.toLowerCase()}`, `${units(s[`border${side}Width`])} ${s[`border${side}Style`]} ${flat(s[`border${side}Color`])}`)
      }
      if (alphaOf(s.backgroundColor) > 0.01) add('background-color', flat(s.backgroundColor))
      const gradient = gradientOf(s)
      if (gradient) add('background-image', gradient)
      const inset = /inset/.test(s.boxShadow) && !s.boxShadow.includes('),') ? s.boxShadow : null
      if (inset) {
        const color = /^(rgba?\([^)]*\)|color\([^)]*\)|#\w+)/.exec(inset)?.[0]
        if (color) add('box-shadow', `${units(inset.slice(color.length).trim())} ${flat(color)}`)
      }
      if (num(s.opacity) < 0.98) add('opacity', String(round(num(s.opacity))))
      if (s.overflow === 'hidden') add('overflow', 'hidden')
      const inherits = (k: 'color' | 'fontFamily' | 'fontSize' | 'fontWeight' | 'lineHeight' | 'letterSpacing' | 'textTransform' | 'textAlign' | 'whiteSpace') => parent !== null && s[k] === parent[k]
      if (!inherits('color')) add('color', flat(s.color))
      if (!inherits('fontFamily')) add('font-family', `font(${familyOf(s)}|${isMono(s) ? 'mono' : 'text'})`)
      if (!inherits('fontSize')) add('font-size', units(s.fontSize))
      if (!inherits('fontWeight')) add('font-weight', s.fontWeight)
      if (!inherits('lineHeight') || !inherits('fontSize')) add('line-height', String(round(num(s.lineHeight) / num(s.fontSize) || 1.3)))
      if (!inherits('letterSpacing') || !inherits('fontSize')) add('letter-spacing', `${round(num(s.letterSpacing) / num(s.fontSize), 3)}em`)
      if (!inherits('textTransform')) add('text-transform', s.textTransform)
      if (!inherits('textAlign')) add('text-align', s.textAlign)
      if (!inherits('whiteSpace') && s.whiteSpace.includes('nowrap')) add('white-space', 'nowrap')
      if (s.textDecorationLine !== 'none') add('text-decoration', s.textDecorationLine)
      return out.join(';')
    }

    /** What ::before and ::after paint (a dot, a tick): an empty box of the same look. */
    const pseudo = (el: Element, which: '::before' | '::after'): string => {
      const s = getComputedStyle(el, which)
      if (s.content === 'none' || s.content === 'normal' || s.display === 'none' || num(s.opacity) < 0.05) return ''
      const w = num(s.width)
      const h = num(s.height)
      const label = /^"(.*)"$/.exec(s.content)?.[1] ?? ''
      if (label.trim() === '' && (w < 2 || h < 2 || alphaOf(s.backgroundColor) < 0.02 || s.maskImage !== 'none' || w > 40)) return ''
      const look = [`display:${s.position === 'absolute' ? 'block' : 'inline-block'}`, 'flex:none']
      if (!label.trim()) look.push(`width:${units(`${w}px`)}`, `height:${units(`${h}px`)}`, `background-color:${flat(s.backgroundColor)}`)
      if (num(s.borderTopLeftRadius)) look.push(`border-radius:${units(s.borderTopLeftRadius)}`)
      if (s.position === 'absolute') look.push('position:absolute', `left:${units(s.left)}`, `top:${units(s.top)}`)
      return `<i class="${rule(look.join(';'))}">${escape(label)}</i>`
    }

    const walk = (el: Element, parent: CSSStyleDeclaration | null): string => {
      if (!shown(el)) return ''
      if (opts.keep && !opts.keep.some((k) => k.contains(el) || el.contains(k))) return ''
      const s = styleOf(el)
      const r = el.getBoundingClientRect()
      if (el.tagName === 'svg') {
        const art = drawing(el as SVGSVGElement, hexOf(s.color))
        if (!art) {
          fits = false
          return ''
        }
        const ground = alphaOf(s.backgroundColor) > 0.02 ? `background-color:${flat(s.backgroundColor)};border-radius:${units(s.borderTopLeftRadius)};padding:${units([s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].join(' '))};` : ''
        const look = rule(`${ground}display:block;flex:none;width:${units(`${round(r.width)}px`)};height:${units(`${round(r.height)}px`)};${num(s.marginRight) || num(s.marginLeft) || num(s.marginTop) || num(s.marginBottom) ? `margin:${units([s.marginTop, s.marginRight, s.marginBottom, s.marginLeft].join(' '))};` : ''}${parent && s.color !== parent.color ? `color:${flat(s.color)}` : ''}`)
        if (art.colors.length === 0) return `<span class="${look}">${art.html}</span>`
        icons.push(`<span>${art.html}</span>`)
        return `<span class="${look}">{{> icon-${icons.length - 1}}}</span>`
      }
      if (['IMG', 'VIDEO', 'CANVAS', 'IFRAME', 'PICTURE', 'INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || s.backgroundImage.includes('url(')) {
        fits = false
        return ''
      }
      const bare = s.display === 'contents'
      let inner = bare ? '' : pseudo(el, '::before')
      for (const n of el.childNodes) {
        if (n.nodeType === 3) {
          const t = n.textContent!.replace(/\s+/g, ' ')
          if (!t.trim()) {
            if (inner && s.display.startsWith('inline')) inner += ' '
          } else if (opts.textAsIs) inner += escape(t)
          else inner += `${t.startsWith(' ') ? ' ' : ''}{{text-${slots.push(t.trim())}}}${t.endsWith(' ') ? ' ' : ''}`
        } else if (n.nodeType === 1) inner += (n as Element).tagName === 'BR' ? '<br>' : walk(n as Element, bare ? parent : s)
      }
      if (bare) return inner
      inner += pseudo(el, '::after')
      let look = css(el, s, parent)
      if (!inner.trim()) {
        const painted = alphaOf(s.backgroundColor) > 0.02 || gradientOf(s)
        if (!painted) return ''
        look += `;flex:none;width:${units(`${round(r.width)}px`)};height:${units(`${round(r.height)}px`)}`
      }
      const tag = /^(inline|inline-block|inline-flex)$/.test(s.display) ? 'span' : 'div'
      return `<${tag} class="${rule(look)}">${inner}</${tag}>`
    }

    const markup = walk(root, null)
    if (!fits || !markup || slots.length > 10 || markup.length > 14_000 || icons.some((i) => i.length > 18_000)) return null
    return { html: markup, rules, slots, icons, colors: [...used] }
  }

  // ── Buttons ───────────────────────────────────────────────────────────────
  const buttons = new Map<string, MeasuredButton>()
  const buttonEls = new Set<Element>()
  for (const el of all) {
    if (!el.matches('a, button, [role="button"]') || inPicture(el)) continue
    const s = styleOf(el)
    const r = el.getBoundingClientRect()
    const text = words(el, 40)
    if (r.height < 28 || r.height > 84 || r.width > 460 || r.width < 60 || text.length < 3) continue
    const inset = /inset/.test(s.boxShadow) ? /^(rgba?\([^)]*\)|color\([^)]*\)|#\w+)/.exec(s.boxShadow)?.[0] : undefined
    const lineCss = num(s.borderTopWidth) > 0 && s.borderTopStyle !== 'none' && num(s.borderLeftWidth) > 0 ? s.borderTopColor : inset
    const line = lineCss && alphaOf(lineCss) > 0.1 ? hexOf(lineCss) : null
    const fill = opaque(s) ? hexOf(s.backgroundColor) : null
    if (!fill && !line) continue
    buttonEls.add(el)
    const radius = Math.min(num(s.borderTopLeftRadius), r.height / 2 + 1)
    const key = [fill, hexOf(s.color), line, radius > r.height / 2 - 2 ? 'round' : Math.round(radius), familyOf(s), s.textTransform].join('|')
    const b = buttons.get(key)
    if (b) {
      b.places += 1
      b.area += Math.round(r.width * r.height)
      if (r.height > b.height) Object.assign(b, { height: Math.round(r.height), padX: num(s.paddingLeft), size: num(s.fontSize), words: text })
    } else
      buttons.set(key, {
        id: `button-${buttons.size}`,
        fill,
        text: hexOf(s.color),
        line,
        radius: radius > r.height / 2 - 2 ? 999 : Math.round(radius),
        height: Math.round(r.height),
        padX: num(s.paddingLeft),
        size: num(s.fontSize),
        family: familyOf(s),
        mono: isMono(s),
        weight: num(s.fontWeight) || 400,
        tracking: round(num(s.letterSpacing) / num(s.fontSize), 3),
        caps: s.textTransform === 'uppercase',
        places: 1,
        area: Math.round(r.width * r.height),
        words: text,
      })
  }

  // ── Boxes and full-width areas ────────────────────────────────────────────
  const sections: MeasuredSection[] = []
  const groups = new Map<string, Element[]>()
  for (const el of all) {
    if (isSvg(el) || inPicture(el) || buttonEls.has(el) || el.matches('header, nav') || el.closest('header, nav') || el.closest('a, button') && !el.matches('a')) continue
    const s = styleOf(el)
    const r = el.getBoundingClientRect()
    const gradient = gradientOf(s)
    if (!opaque(s) && !gradient) continue
    const own = opaque(s) ? hexOf(s.backgroundColor) : ground(el)
    if (own === ground(el.parentElement) && !gradient) continue
    if (r.width >= pageWidth * 0.85) {
      if (r.height >= 280 && words(el, 10)) {
        const h = el.querySelector('h1, h2, h3, p')
        sections.push({
          id: `section-${sections.length}`,
          fill: own,
          gradient: gradient && !opaque(s) ? gradient : null,
          glow: gradient && opaque(s) ? gradient : null,
          radius: num(s.borderTopLeftRadius) || num(s.borderBottomLeftRadius),
          height: Math.round(r.height),
          text: hexOf(styleOf(h ?? el).color),
          words: words(el),
        })
      }
      continue
    }
    if (r.width < 150 || r.height < 56 || words(el, 10).length < 4) continue
    // The same kind of box: same corners and padding, next to each other or the same element of the page.
    const key = [Math.max(num(s.borderTopLeftRadius), num(s.borderBottomLeftRadius)), Math.round(num(s.paddingLeft)), Math.round(num(s.paddingBottom)), el.tagName, el.classList[0] ?? ''].join('|')
    groups.set(key, [...(groups.get(key) ?? []), el])
  }
  const boxes: MeasuredBox[] = []
  for (const group of groups.values()) {
    const fillOf = (el: Element) => {
      const s = styleOf(el)
      return { fill: opaque(s) ? hexOf(s.backgroundColor) : ground(el), gradient: gradientOf(s) }
    }
    const fills = new Map<string, Element[]>()
    for (const el of group) {
      const f = fillOf(el)
      const key = f.gradient ?? f.fill
      fills.set(key, [...(fills.get(key) ?? []), el])
    }
    const sorted = [...fills.values()].sort((a, b) => b.length - a.length)
    // Drawn from the plainest of its kind: the fewest texts and painted ornaments.
    const inside = (el: Element) => [...el.querySelectorAll('*')].filter((c) => shown(c) && !isSvg(c))
    const texted = (el: Element) => inside(el).filter((c) => directText(c))
    const load = (el: Element) => inside(el).filter((c) => directText(c) || (!c.children.length && opaque(styleOf(c)))).length
    const best = [...sorted[0]!].sort((a, b) => load(a) - load(b))[0]!
    // Title and text alone: the biggest letters, and the longest text beside them.
    const bySize = [...texted(best)].sort((a, b) => num(styleOf(b).fontSize) - num(styleOf(a).fontSize))
    const title = bySize[0]
    /** Title and text of one box, as its words. */
    const pair = (el: Element): [string, string] | null => {
      const own = texted(el).sort((a, b) => num(styleOf(b).fontSize) - num(styleOf(a).fontSize))
      const rest = own.filter((c) => c !== own[0] && !own[0]!.contains(c)).sort((a, b) => directText(b).length - directText(a).length)[0]
      return own[0] && rest ? [words(own[0], 60), words(rest, 160)] : null
    }
    const body = title && bySize.filter((c) => c !== title && !title.contains(c) && !c.contains(title)).sort((a, b) => directText(b).length - directText(a).length)[0]
    const s = styleOf(best)
    const r = best.getBoundingClientRect()
    let nested = false
    for (let at = best.parentElement; at && at !== document.body; at = at.parentElement) if (group.every((g) => g !== at) && [...groups.values()].some((g) => g !== group && g.includes(at!))) nested = true
    const parents = new Set(group.map((el) => el.parentElement))
    boxes.push({
      id: `box-${boxes.length}`,
      ...fillOf(best),
      otherFills: sorted.slice(1).map((g) => fillOf(g[0]!)).filter((f) => !f.gradient).map((f) => f.fill),
      radius: Math.max(num(s.borderTopLeftRadius), num(s.borderBottomLeftRadius)),
      padding: num(s.paddingLeft),
      width: Math.round(r.width),
      height: Math.round(r.height),
      places: group.length,
      repeated: group.length > 2 && parents.size < group.length,
      nested,
      words: words(best, 160),
      links: best.querySelectorAll('a, button').length,
      fields: best.querySelectorAll('input, textarea, select').length,
      snippet: snippet(best),
      gap: best.parentElement && /flex|grid/.test(styleOf(best.parentElement).display) ? num(styleOf(best.parentElement).columnGap) || null : null,
      examples: sorted.flat().map(pair).filter((x) => x !== null).slice(0, 4),
      plain: title && body ? snippet(best, { keep: [title, body] }) : null,
    })
  }

  // ── Marker, two-tone headline ─────────────────────────────────────────────
  let marker: SiteMeasure['marker'] = null
  for (const el of all) {
    const s = styleOf(el)
    if (!s.display.startsWith('inline') || s.display !== 'inline' || !directText(el) || !el.parentElement || el.closest('a, button')) continue
    const flatFill = opaque(s) ? hexOf(s.backgroundColor) : null
    // It marks words inside a sentence: the line goes on around it.
    if (!flatFill || flatFill === ground(el.parentElement) || !directText(el.parentElement)) continue
    if (!marker || el.tagName === 'MARK') marker = { fill: flatFill, text: hexOf(s.color), radius: num(s.borderTopLeftRadius), words: directText(el).slice(0, 60) }
  }
  let twoTone: SiteMeasure['twoTone'] = null
  for (const h of all) {
    if (twoTone || !h.matches('h1, h2') || inPicture(h)) continue
    const runs = [h, ...h.querySelectorAll('*')].filter((el) => shown(el) && !isSvg(el) && directText(el)).map((el) => ({ css: styleOf(el).color, words: directText(el) }))
    const tones = [...new Set(runs.map((x) => x.css))]
    if (tones.length !== 2) continue
    const said = (css: string) => runs.filter((x) => x.css === css).map((x) => x.words).join(' ').slice(0, 80)
    const value = (css: string) => (alphaOf(css) > 0.995 ? hexOf(css) : `${hexOf(css)}${Math.round(alphaOf(css) * 255).toString(16).padStart(2, '0')}`)
    twoTone = { first: value(tones[0]!), second: value(tones[1]!), firstWords: said(tones[0]!), secondWords: said(tones[1]!) }
  }

  // ── What the site says: its big headlines with the text under them ────────
  const says: SiteMeasure['says'] = []
  for (const h of all) {
    if (!h.matches('h1, h2') || inPicture(h) || h.closest('footer') || says.length >= 8) continue
    const headline = words(h, 200)
    if (headline.length < 6 || headline.length > 90) continue
    const near = h.closest('section, header, article, main') ?? document.body
    const text = [...near.querySelectorAll('p')].find((p) => shown(p) && !inPicture(p) && h.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING && words(p, 400).length >= 20)
    says.push({ headline, text: text && words(text, 400).length <= 220 ? words(text, 220) : null, ground: ground(h) })
  }

  // ── Logo: the link home that carries a drawing; the plainest drawing of it wins ──
  const home = [...document.querySelectorAll('a[href]')].filter((a) => {
    const u = new URL((a as HTMLAnchorElement).href, location.href)
    return u.origin === location.origin && (u.pathname === '/' || u.pathname === location.pathname) && !u.hash && shown(a) && a.querySelector('svg, img')
  })
  let logo: { snippet: Snippet | null; height: number } | null = null
  for (const a of home) {
    const s = snippet(a, { textAsIs: true })
    const height = Math.round(a.getBoundingClientRect().height)
    if (!logo) {
      a.setAttribute('data-ee-logo', '')
      logo = { snippet: s, height }
    } else if (!logo.snippet && s) logo = { snippet: s, height }
  }
  if (!logo) {
    const img = [...document.querySelectorAll('header img, header svg, nav img, nav svg, [class*="logo" i] img, [class*="logo" i] svg')].find((el) => shown(el) && el.getBoundingClientRect().width >= 40)
    if (img) {
      img.setAttribute('data-ee-logo', '')
      logo = { snippet: null, height: Math.round(img.getBoundingClientRect().height) }
    }
  }

  const line = [...lines.entries()].sort((a, b) => b[1] - a[1])[0]?.[0].split('|')
  const stroke = [...strokes.entries()].sort((a, b) => b[1] - a[1])[0]
  return {
    background,
    colors: [...colors.values()].sort((a, b) => b.area - a.area || b.letters - a.letters),
    texts: [...texts.values()].sort((a, b) => b.letters - a.letters),
    boxes: boxes.sort((a, b) => b.places - a.places),
    sections,
    buttons: [...buttons.values()].sort((a, b) => b.area - a.area),
    marker,
    twoTone,
    says,
    line: line ? { color: alphaOf(line[0]!) > 0.995 ? hexOf(line[0]!) : `${hexOf(line[0]!)}${Math.round(alphaOf(line[0]!) * 255).toString(16).padStart(2, '0')}`, width: num(line[1]!) } : null,
    iconStroke: stroke?.[0] ?? null,
    logo,
  }
}
