import type {Theme} from '@unocss/preset-wind4'
import {colors} from './colors.js'
import {ease} from './motion.js'
import {animation} from './animation.js'
import {dataStates, ariaStates} from './variants.js'
import {container} from './panel.js'

export {neutralColors, statusColors, statusTextColors, statusTextUtilities} from './colors.js'
export {shadows} from './shadow.js'
export {text} from '@unocss/preset-wind4/theme'

export const variablePrefix = 'unx-'

const radius = {
  xs: '3px',
  sm: '4px',
  lg: '8px',
  xl: '12px',
  pill: '999px',
} satisfies Theme['radius']

const font = {
  sans: "'Source Sans 3', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
  mono: "'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace",
  display: "'Archivo', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
} satisfies Theme['font']

export const theme = {
  colors,
  radius,
  font,
  ease,
  animation,
  leading: {
    'chat-gutter': 'var(--chat-trace-gutter)',
  },
  data: dataStates,
  aria: ariaStates,
  container,
} satisfies Theme
