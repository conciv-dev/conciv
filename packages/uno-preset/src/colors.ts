import type {Theme} from '@unocss/preset-wind4'
import type {StaticShortcutMap} from 'unocss'

const statusStems = {primary: 'accent', error: 'danger', success: 'success', warning: 'warn'} as const

function statusColor(stem: string) {
  return {DEFAULT: `var(--chat-${stem})`, hover: `var(--chat-${stem}-hover)`, soft: `var(--chat-${stem}-soft)`}
}

const statuses = Object.entries(statusStems)

export const colorShortcuts = {
  'bg-base': 'bg-$chat-surface',
  'bg-secondary': 'bg-$chat-canvas',
  'bg-raised': 'bg-$chat-raised',
  'bg-sunken': 'bg-$chat-sunken',
  'bg-hover': 'bg-$chat-fill',
  'bg-active': 'bg-$chat-fill-strong',
  'bg-backdrop': 'bg-$chat-backdrop',
  'color-base': 'color-$chat-text',
  'color-muted': 'color-$chat-text-secondary',
  'color-faint': 'color-$chat-text-muted',
  'color-inverted': 'color-$chat-on-color',
  'border-base': 'border-$chat-border',
  'border-strong': 'border-$chat-border-strong',
  'border-control': 'border-$chat-border-control',
  ...Object.fromEntries(
    statuses.flatMap(([name, stem]) =>
      ['color', 'text'].map((utility) => [`${utility}-${name}`, `color-$chat-${stem}-text`]),
    ),
  ),
} satisfies StaticShortcutMap

export const statusColors = Object.fromEntries(
  statuses.map(([name, stem]): [string, ReturnType<typeof statusColor>] => [name, statusColor(stem)]),
)

export const colors = {
  ...statusColors,
  transparent: 'transparent',
  current: 'currentColor',
  inherit: 'inherit',
} satisfies Theme['colors']
