import * as culori from 'culori'
import { oklch as toOklch } from 'culori'

/** How far apart two colours look (CIEDE2000; about 2 is the first difference anyone sees). The SDK's types leave this function of culori out. */
export const distance = (culori as unknown as { differenceCiede2000: () => (a: string, b: string) => number }).differenceCiede2000()

/** Lightness, colourfulness and hue of a measured hex colour; a grey has no hue (0). */
export function lch(hex: string): { l: number; c: number; h: number } {
  const o = toOklch(hex)
  if (!o) throw new Error(`not a colour: ${hex}`)
  return { l: o.l, c: o.c, h: o.h ?? 0 }
}
