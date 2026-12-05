import type {Theme} from '@unocss/preset-wind4'
import {escapeSelector, type Preflight} from 'unocss'

export const spacing = {
  'chat-mark': 'var(--chat-mark)',
  'chat-mark-dot': 'var(--chat-mark-dot)',
} satisfies Theme['spacing']

export const spacingPreflight: Preflight<Theme> = {
  layer: 'theme',
  getCSS: ({theme}) => {
    const keys = Object.entries(theme.spacing ?? {}).filter(([key]) => key !== 'DEFAULT')
    const declarations = keys.map(([key, value]) => `--${escapeSelector(`spacing-${key}`)}:${value};`)
    return `:root,:host{${declarations.join('')}}`
  },
}
