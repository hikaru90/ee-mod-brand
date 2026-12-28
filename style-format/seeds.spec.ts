import { describe, expect, it } from 'vitest'
import {
  brandSeedsSchema,
  SEED_SHAPE_DESCRIPTION,
  type BrandSeeds,
} from './seeds'

export function validSeeds(overrides: Partial<BrandSeeds> = {}): BrandSeeds {
  return {
    seedColor: { l: 0.55, c: 0.14, h: 152 },
    neutralTintHue: 152,
    accentHueShift: 24,
    chromaCurve: 'tailwind',
    darkModeStrategy: 'invert-tone',
    fonts: {
      fontPrimary: 'Inter',
      fontSecondary: 'UnifrakturMaguntia',
      fontMono: 'Geist Mono',
    },
    fluidScale: {
      baseSize: { min: 16, max: 18 },
      scaleRatio: { min: 1.125, max: 1.2 },
      viewport: { min: 400, max: 1200 },
      scaleSteps: 5,
      trackingCurve: 'negative-on-display',
    },
    spaceRhythm: [0.25, 0.5, 1, 1.5, 2],
    shapeCharacter: 'soft',
    radiusBase: '0.5rem',
    elevation: 'subtle',
    motionPersonality: 'productive',
    grain: 0.04,
    ...overrides,
  }
}

describe('brandSeedsSchema', () => {
  it('accepts a valid seed block', () => {
    expect(brandSeedsSchema.safeParse(validSeeds()).success).toBe(true)
  })

  it('accepts null accentHueShift and optional imageryDirection', () => {
    const seeds = validSeeds({
      accentHueShift: null,
      imageryDirection: { style: 'editorial photography, natural light' },
    })
    expect(brandSeedsSchema.safeParse(seeds).success).toBe(true)
  })

  const table: Array<[string, (s: BrandSeeds) => BrandSeeds]> = [
    ['seedColor l below 0', (s) => ({ ...s, seedColor: { ...s.seedColor, l: -0.1 } })],
    ['seedColor c above 0.4', (s) => ({ ...s, seedColor: { ...s.seedColor, c: 0.5 } })],
    ['seedColor h above 360', (s) => ({ ...s, seedColor: { ...s.seedColor, h: 361 } })],
    ['neutralTintHue above 360', (s) => ({ ...s, neutralTintHue: 400 })],
    ['unknown chromaCurve', (s) => ({ ...s, chromaCurve: 'neon' as BrandSeeds['chromaCurve'] })],
    ['unknown darkModeStrategy', (s) => ({ ...s, darkModeStrategy: 'solarized' as BrandSeeds['darkModeStrategy'] })],
    ['empty font name', (s) => ({ ...s, fonts: { ...s.fonts, fontPrimary: '' } })],
    ['baseSize inverted', (s) => ({ ...s, fluidScale: { ...s.fluidScale, baseSize: { min: 20, max: 16 } } })],
    ['scaleRatio not > 1', (s) => ({ ...s, fluidScale: { ...s.fluidScale, scaleRatio: { min: 1, max: 1.2 } } })],
    ['viewport not increasing', (s) => ({ ...s, fluidScale: { ...s.fluidScale, viewport: { min: 1200, max: 400 } } })],
    ['scaleSteps below 4', (s) => ({ ...s, fluidScale: { ...s.fluidScale, scaleSteps: 3 } })],
    ['scaleSteps above 8', (s) => ({ ...s, fluidScale: { ...s.fluidScale, scaleSteps: 9 } })],
    ['scaleSteps non-integer', (s) => ({ ...s, fluidScale: { ...s.fluidScale, scaleSteps: 5.5 } })],
    ['unknown trackingCurve', (s) => ({ ...s, fluidScale: { ...s.fluidScale, trackingCurve: 'wild' as BrandSeeds['fluidScale']['trackingCurve'] } })],
    ['spaceRhythm too short', (s) => ({ ...s, spaceRhythm: [1, 2] })],
    ['spaceRhythm too long', (s) => ({ ...s, spaceRhythm: [1, 1, 1, 1, 1, 1, 1, 1, 1] })],
    ['spaceRhythm non-positive', (s) => ({ ...s, spaceRhythm: [0, 1, 2, 3] })],
    ['unknown shapeCharacter', (s) => ({ ...s, shapeCharacter: 'round' as BrandSeeds['shapeCharacter'] })],
    ['radiusBase not a css length', (s) => ({ ...s, radiusBase: 'big' })],
    ['unknown elevation', (s) => ({ ...s, elevation: 'sky' as BrandSeeds['elevation'] })],
    ['unknown motionPersonality', (s) => ({ ...s, motionPersonality: 'sleepy' as BrandSeeds['motionPersonality'] })],
    ['grain above 1', (s) => ({ ...s, grain: 1.5 })],
    ['grain below 0', (s) => ({ ...s, grain: -0.1 })],
  ]

  for (const [name, mutate] of table) {
    it(`rejects ${name}`, () => {
      expect(brandSeedsSchema.safeParse(mutate(validSeeds())).success).toBe(false)
    })
  }

  // Wish 286e604f: the prompt allowed `imageryDirection: null`, the check refused it, so every
  // candidate whose model followed the prompt was thrown away. What the model is told and what is
  // checked must agree on the type of every field, optional ones included.
  type Told = { type?: unknown; properties?: Record<string, unknown>; items?: unknown }
  const PROBES: Record<string, unknown> = { null: null, string: '16px', number: 5, object: {}, array: [], boolean: true }

  function fieldsOf(told: Told, value: unknown, path: (string | number)[] = []): Array<{ path: (string | number)[]; told: Told }> {
    const own = path.length ? [{ path, told }] : []
    if (told.properties) {
      return [...own, ...Object.entries(told.properties).flatMap(([k, v]) => fieldsOf(v as Told, (value as Record<string, unknown>)[k], [...path, k]))]
    }
    return told.items ? [...own, ...fieldsOf(told.items as Told, (value as unknown[])[0], [...path, 0])] : own
  }

  const full = validSeeds({ imageryDirection: { style: 'natural light' } })
  const fields = fieldsOf(SEED_SHAPE_DESCRIPTION as Told, full)

  it('tells the model about every field that is checked', () => {
    expect(Object.keys(SEED_SHAPE_DESCRIPTION.properties!).sort()).toEqual(Object.keys(brandSeedsSchema.shape).sort())
    expect(fields.map((f) => f.path.join('.'))).toContain('imageryDirection.style')
    expect(fields.map((f) => f.path.join('.'))).toContain('fluidScale.baseSize.min')
  })

  for (const { path, told } of fields) {
    it(`tells the model the type that is checked: ${path.join('.')}`, () => {
      const accepted = Object.keys(PROBES).filter((type) => {
        const seeds = structuredClone(full) as unknown as Record<string | number, unknown>
        const parent = path.slice(0, -1).reduce((at, k) => at[k] as Record<string | number, unknown>, seeds)
        parent[path[path.length - 1]] = PROBES[type]
        const issues = brandSeedsSchema.safeParse(seeds).error?.issues ?? []
        const wrongType = (i: (typeof issues)[number]) =>
          i.path.length === path.length && (i.code === 'invalid_type' || (i.code === 'invalid_value' && typeof PROBES[type] !== 'string'))
        return !issues.some(wrongType)
      })
      const types = [told.type].flat().map((t) => (t === 'integer' ? 'number' : t))
      expect(types.sort()).toEqual(accepted.sort())
    })
  }

  it('says the rules JSON Schema has no word for (a pair must rise)', () => {
    const scale = (SEED_SHAPE_DESCRIPTION.properties!.fluidScale as Told).properties as Record<string, { description?: string }>
    for (const pair of ['baseSize', 'scaleRatio', 'viewport']) expect(scale[pair].description).toMatch(/max must be/)
  })

  it('exposes a plain-JSON shape description for the LLM prompt', () => {
    expect(SEED_SHAPE_DESCRIPTION.type).toBe('object')
    expect(Object.keys(SEED_SHAPE_DESCRIPTION.properties!)).toContain('seedColor')
    expect(JSON.parse(JSON.stringify(SEED_SHAPE_DESCRIPTION))).toEqual(SEED_SHAPE_DESCRIPTION)
  })
})
