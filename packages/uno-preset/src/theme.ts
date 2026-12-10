import type {Theme} from '@unocss/preset-wind4'
import {leading} from '@unocss/preset-wind4/theme'
import {colors} from './colors.js'
import {ease} from './motion.js'
import {animation} from './animation.js'
import {dataStates, ariaStates} from './variants.js'
import {container} from './panel.js'

export {neutralColors, statusColors, statusTextColors, statusTextUtilities} from './colors.js'
export {shadows} from './shadow.js'

export const variablePrefix = 'unx-'

const text = {
  '2xs': {fontSize: 'var(--chat-text-micro)', lineHeight: leading.none},
  xs: {fontSize: 'var(--chat-text-xs)', lineHeight: leading.snug},
  sm: {fontSize: 'var(--chat-text-sm)', lineHeight: leading.normal},
  md: {fontSize: 'var(--chat-text-md)', lineHeight: leading.normal},
  base: {fontSize: 'var(--chat-text-body)', lineHeight: leading.relaxed},
  lg: {fontSize: 'var(--chat-text-lg)', lineHeight: leading.normal},
  xl: {fontSize: '1.375rem', lineHeight: leading.tight},
} satisfies Theme['text']

export const radius = {
  xs: 'var(--chat-radius-xs)',
  sm: 'var(--chat-radius-sm)',
  lg: 'var(--chat-radius-lg)',
  xl: 'var(--chat-radius-xl)',
  pill: 'var(--chat-radius-pill)',
} satisfies Theme['radius']

export const font = {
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
  text,
  leading: {
    chat: '1.45',
    'chat-gutter': 'var(--chat-trace-gutter)',
  },
  tracking: {
    'chat-caps': '0.13em',
    'chat-tight': '-0.012em',
  },
  data: dataStates,
  aria: ariaStates,
  container,
} satisfies Theme
