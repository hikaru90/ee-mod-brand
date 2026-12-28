import { designSchema, type Design, type DesignInput } from './types'

/** A small design system the specs share. */
export const testDesign = (over: Partial<DesignInput> = {}): Design =>
  designSchema.parse({
    colors: [
      { id: 'ink', name: 'Ink', value: '#000000' },
      { id: 'signal', name: 'Signal', value: '#ffc800', max: 1 },
      { id: 'flag', name: 'Flag', value: '#003399', only: ['badge'] },
    ],
    type: [{ id: 'headline', name: 'Headline', font: 'display', canvas: 100, email: 32, lineHeight: 1.1 }],
    minCanvasText: 28,
    css: '.pill{background:var(--ds-signal)}',
    parts: [
      { id: 'badge', name: 'Badge', channel: 'canvas', html: '<div class="badge">EU</div>', required: true },
      { id: 'pill', name: 'Pill', channel: 'canvas', html: '<span class="pill">{{text}}</span>', slots: [{ id: 'text', label: 'Text', sample: 'Look' }] },
      { id: 'mail-title', name: 'Title', channel: 'email', html: '<table><tbody><tr><td>{{title}}</td></tr></tbody></table>', slots: [{ id: 'title', label: 'Title', sample: 'Hello' }] },
      { id: 'mail-logo', name: 'Logo', channel: 'email', html: '<table><tbody><tr><td><img src="asset:mark"></td></tr></tbody></table>' },
    ],
    layouts: [
      { id: 'question', name: 'Question', channel: 'canvas', html: '{{> badge}}<h1 class="t-headline">{{headline}}</h1>{{> pill text=button}}', slots: [{ id: 'headline', label: 'Headline', sample: 'Who?' }, { id: 'button', label: 'Button', sample: 'Look' }] },
      { id: 'news', name: 'News', channel: 'email', html: '{{> mail-logo}}\n{{> mail-title title=headline}}', slots: [{ id: 'headline', label: 'Headline', sample: 'News for you' }] },
    ],
    rules: [
      { id: 'one', kind: 'do', text: 'One message', about: 'words' },
      { id: 'bars', kind: 'dont', text: 'Bars on the left', about: 'look' },
    ],
    ...over,
  })
