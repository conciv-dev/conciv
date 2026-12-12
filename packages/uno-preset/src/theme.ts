import type {Theme} from '@unocss/preset-wind4'
import {animation} from './motion.js'

export {neutralColors, statusColors, statusTextColors, statusTextUtilities} from './colors.js'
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

export const ease = {
  out: 'cubic-bezier(0.22, 1, 0.36, 1)',
  'in-out': 'cubic-bezier(0.4, 0, 0.2, 1)',
  expo: 'cubic-bezier(0.16, 1, 0.3, 1)',
} satisfies Theme['ease']

export const shadow = {
  sm: '0 2px 10px light-dark(rgba(15, 18, 24, 0.14), rgba(0, 0, 0, 0.5))',
  lg: '0 16px 44px light-dark(rgba(15, 18, 24, 0.18), rgba(0, 0, 0, 0.6))',
} satisfies Theme['shadow']

const property = {translate: 'translate', scale: 'scale', rotate: 'rotate'} satisfies Theme['property']

export const theme = {
  radius,
  font,
  ease,
  shadow,
  property,
  animation,
  leading: {
    'chat-gutter': 'var(--chat-trace-gutter)',
  },
  data: {
    open: 'state="open"',
    closed: 'state="closed"',
    checked: 'state="checked"',
    vertical: 'orientation="vertical"',
    horizontal: 'orientation="horizontal"',
    disabled: 'disabled',
    readonly: 'readonly',
    highlighted: 'highlighted',
    selected: 'selected',
    active: 'active',
    'focus-visible': 'focus-visible',
  },
  aria: {
    invalid: 'invalid="true"',
    current: 'current',
  },
  container: {narrow: '400px'},
} satisfies Theme
