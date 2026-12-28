import { styleFamilies, styleFontCss } from './style-fonts'

/**
 * The @font-face rules a page needs to show a style in its own typefaces. The app never wears the brand
 * (owner 2026-12-22), so each page that previews it loads them itself. '' while the box still downloads a
 * font: the preview then shows the stack's next one, and the next visit has it.
 */
export function previewFontCss(style: { cssVars: Record<string, string> } | null): Promise<string> {
  return style ? styleFontCss(styleFamilies(style.cssVars, ['--font-display', '--font-sans']), 'linked') : Promise.resolve('')
}
