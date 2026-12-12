import type {Theme} from '@unocss/preset-wind4'
import {leading} from '@unocss/preset-wind4/theme'
import {colors} from './colors.js'
import {animation} from './animation.js'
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
  text: {
    xs: {fontSize: '0.6875rem', lineHeight: leading.snug},
    sm: {fontSize: '0.75rem', lineHeight: leading.normal},
    base: {fontSize: '0.875rem', lineHeight: leading.relaxed},
    lg: {fontSize: '1rem', lineHeight: leading.normal},
  },
  leading: {chat: '1.45', 'chat-gutter': 'var(--chat-trace-gutter)'},
  tracking: {'chat-caps': '0.13em', 'chat-tight': '-0.012em'},
  data: dataStates,
  aria: ariaStates,
  container,
} satisfies Theme
