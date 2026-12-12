import type {Theme} from '@unocss/preset-wind4'
import {colors} from './colors.js'
import {animation} from './animation.js'
import {text, lineHeight, letterSpacing} from './type-scale.js'
import {dataStates, ariaStates} from './variants.js'
import {container} from './panel.js'

export {neutralColors, statusColors, statusTextColors, statusTextUtilities} from './colors.js'
export {shadows} from './shadow.js'

export const variablePrefix = 'unx-'

function tokenVariables(prefix: string, keys: string[]): Record<string, string> {
  return Object.fromEntries(keys.map((key) => [key, `var(--${prefix}-${key})`]))
}

export const theme = {
  colors,
  radius: tokenVariables('radius', ['xs', 'sm', 'md', 'lg', 'xl', 'pill']),
  font: tokenVariables('font', ['sans', 'mono', 'display']),
  ease: tokenVariables('ease', ['out', 'in-out', 'expo']),
  shadow: tokenVariables('shadow', ['sm', 'lg']),
  animation,
  text,
  leading: lineHeight,
  tracking: letterSpacing,
  data: dataStates,
  aria: ariaStates,
  container,
} satisfies Theme
