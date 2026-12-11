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
  xs: 'var(--chat-radius-xs)',
  sm: 'var(--chat-radius-sm)',
  lg: 'var(--chat-radius-lg)',
  xl: 'var(--chat-radius-xl)',
  pill: 'var(--chat-radius-pill)',
} satisfies Theme['radius']

const font = {
  sans: 'var(--chat-font)',
  mono: 'var(--chat-mono)',
  display: 'var(--chat-font-display)',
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
