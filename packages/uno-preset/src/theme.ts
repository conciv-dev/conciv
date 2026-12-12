import type {Theme} from '@unocss/preset-wind4'
import type {StaticShortcutMap} from 'unocss'
import {animation} from './motion.js'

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

const ease = {
  out: 'cubic-bezier(0.22, 1, 0.36, 1)',
  'in-out': 'cubic-bezier(0.4, 0, 0.2, 1)',
  expo: 'cubic-bezier(0.16, 1, 0.3, 1)',
  'power1-out': 'cubic-bezier(0.25, 0.46, 0.45, 0.94)',
  'power2-out': 'cubic-bezier(0.215, 0.61, 0.355, 1)',
  'power3-out': 'cubic-bezier(0.165, 0.84, 0.44, 1)',
  'power3-in-out': 'cubic-bezier(0.77, 0, 0.175, 1)',
} satisfies Theme['ease']

export const duration = {
  'collapse-open': '200ms',
  'collapse-close': '150ms',
} satisfies Theme['duration']

export const shadow = {
  sm: '0 2px 10px light-dark(rgba(15, 18, 24, 0.14), rgba(0, 0, 0, 0.5))',
  lg: '0 16px 44px light-dark(rgba(15, 18, 24, 0.18), rgba(0, 0, 0, 0.6))',
} satisfies Theme['shadow']

const property = {translate: 'translate', scale: 'scale', rotate: 'rotate'} satisfies Theme['property']

export const theme = {
  radius,
  font,
  ease,
  duration,
  shadow,
  property,
  animation,
  leading: {
    'trace-gutter': 'var(--chat-trace-gutter)',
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

export const zLayers = {
  'z-whiteboard': 'z-[-30]',
  'z-panel-side-ruler': 'z-[-20]',
  'z-drawer-pass-through-fill': 'z-[-10]',
  'z-agent-mask': 'z-[-5]',
  'z-earlier-messages': 'z-[10]',
  'z-status-group': 'z-[20]',
  'z-quick-grabber': 'z-[30]',
  'z-code-actions': 'z-[40]',
  'z-panel-handles': 'z-[50]',
  'z-permission-strip': 'z-[60]',
  'z-status-count': 'z-[70]',
  'z-error-banner': 'z-[90]',
  'z-floating-panel': 'z-[110]',
  'z-toast': 'z-[120]',
  'z-toast-stack': 'z-[var(--z-index)]',
  'z-modal-backdrop': 'z-[140]',
  'z-modal-content': 'z-[150]',
  'z-drawer-backdrop': 'z-[160]',
  'z-drawer-content': 'z-[170]',
  'z-dropdown': 'z-[180]',
  'z-tooltip': 'z-[190]',
  'z-drag-preview': 'z-[200]',
  'z-edge-tab': 'z-[210]',
} satisfies StaticShortcutMap
