export * as ColorMachine from './color-machine.js'
import {differenceCiede2000, formatHex, formatHex8, interpolate, parse} from 'culori'

const WHITE = '#ffffff'

const difference = differenceCiede2000()

export function alpha(color: string): number | null {
  const parsed = parse(color)
  return parsed === undefined ? null : (parsed.alpha ?? 1)
}

export function opaque(color: string): boolean {
  const shown = alpha(color)
  return shown !== null && shown > 0
}

export function toHex(color: string): string | null {
  const parsed = parse(color)
  return parsed === undefined ? null : formatHex(parsed)
}

export function blend(color: string, over: string, opacity: number): string {
  const top = parse(color)
  if (top === undefined) return color
  const bottom = parse(over)
  const shown = (top.alpha ?? 1) * opacity
  if (bottom === undefined || shown >= 1) return formatHex(top)
  return formatHex(interpolate([bottom, {...top, alpha: 1}], 'rgb')(shown))
}

export function near(a: string, b: string, deltaE: number): boolean {
  return distance(a, b) <= deltaE
}

export function distance(a: string, b: string): number {
  const from = parse(a)
  const to = parse(b)
  if (from === undefined || to === undefined) return 0
  return difference(from, to)
}

export function under(colors: readonly string[]): string {
  return colors.find(opaque) ?? WHITE
}

export function liveHex(color: string): string {
  const parsed = parse(color)
  if (parsed === undefined) return color
  return parsed.alpha !== undefined && parsed.alpha < 1 ? formatHex8(parsed) : formatHex(parsed)
}
