import type { MeasuredBox, SiteMeasure } from './types'

/** A small measured website (specs): black on white, grey tiles, one yellow accent. */
const tile: MeasuredBox = {
  id: 'box-0', fill: '#efefef', gradient: null, otherFills: ['#ffc800'], radius: 32, padding: 24, width: 287, height: 211, places: 6,
  repeated: true, nested: false, words: 'Post Alles an einem Ort', links: 0, fields: 0, snippet: null, gap: 12,
  examples: [['Post', 'Alles an einem Ort.'], ['Anrufe', 'Ein Klick genügt.']],
  plain: {
    html: '<div class="s2"><div class="s0">{{text-1}}</div><div class="s1">{{text-2}}</div></div>',
    rules: [
      'display:block;font-family:font(Lora|text);font-size:calc(22 * var(--k))',
      'display:block;color:color-mix(in srgb, #000000 72%, transparent)',
      'display:block;padding:calc(24 * var(--k));background-color:#efefef;color:#000000;font-family:font(Inter|text);font-size:calc(16 * var(--k))',
    ],
    slots: ['Post', 'Alles an einem Ort.'],
    icons: [],
    colors: ['#efefef', '#000000'],
  },
}
const color = (hex: string, area: number, more: Partial<SiteMeasure['colors'][number]> = {}) => ({ hex, area, places: area ? 4 : 0, letters: 0, inPictures: 0, samples: [], ...more })
const text = { generic: 'sans-serif', mono: false, line: 1.5, tracking: 0, caps: false, alpha: 1, color: '#000000', sample: '' }

export const measuredSite = (): SiteMeasure => ({
  title: 'Hofladen Winter',
  background: '#ffffff',
  colors: [color('#000000', 900_000, { letters: 4000 }), color('#efefef', 600_000), color('#111111', 90_000), color('#ffc800', 40_000), color('#ffffff', 20_000), color('#dcedf3', 60), color('#fff2c2', 0, { inPictures: 1 })],
  texts: [
    { ...text, family: 'Lora', generic: 'serif', size: 84, weight: 400, line: 1, letters: 60, heading: 1 },
    { ...text, family: 'Inter', size: 16, weight: 400, letters: 3000, heading: 0, alpha: 0.72 },
  ],
  boxes: [tile],
  sections: [],
  buttons: [{ id: 'button-0', fill: '#000000', text: '#ffffff', line: null, radius: 999, height: 60, padX: 32, size: 14, family: 'Inter', mono: false, weight: 500, tracking: 0, caps: false, places: 3, area: 30_000, words: 'Jetzt bestellen' }],
  marker: { fill: '#ffc800', text: '#111111', radius: 4, words: 'heute frisch' },
  twoTone: null,
  says: [{ headline: 'Frisch vom Hof.', text: 'Gemüse, Brot und Eier aus der Region.', ground: '#ffffff' }],
  line: { color: '#0000001a', width: 1 },
  iconStroke: 1.6,
  logo: null,
})
