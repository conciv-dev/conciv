import type {Theme} from '@unocss/preset-wind4'
import type {StaticShortcutMap} from 'unocss'

export const neutralColors = {
  bg: {
    base: 'chat-surface',
    secondary: 'chat-canvas',
    raised: 'chat-raised',
    sunken: 'chat-sunken',
    hover: 'chat-fill',
    active: 'chat-fill-strong',
    backdrop: 'chat-backdrop',
  },
  color: {base: 'chat-text', muted: 'chat-text-secondary', faint: 'chat-text-muted', inverted: 'chat-on-color'},
  border: {base: 'chat-border', strong: 'chat-border-strong', control: 'chat-border-control'},
} as const

export const statusTextUtilities = ['color', 'text'] as const

export const statusTextColors = mapStatuses((stem) => `chat-${stem}-text`)

export const colorShortcuts = Object.fromEntries([
  ...Object.entries(neutralColors).flatMap(([utility, names]) =>
    Object.entries(names).map(([name, variable]) => [`${utility}-${name}`, `${utility}-$${variable}`]),
  ),
  ...Object.entries(statusTextColors).flatMap(([name, variable]) =>
    statusTextUtilities.map((utility) => [`${utility}-${name}`, `color-$${variable}`]),
  ),
]) satisfies StaticShortcutMap

export const statusColors = mapStatuses(statusColor)

export const colors = {
  ...statusColors,
  transparent: 'transparent',
  current: 'currentColor',
  inherit: 'inherit',
} satisfies Theme['colors']

function mapStatuses<T>(value: (stem: string) => T) {
  return {primary: value('accent'), error: value('danger'), success: value('success'), warning: value('warn')}
}

function statusColor(stem: string) {
  return {
    DEFAULT: `var(--chat-${stem})`,
    hover: `var(--chat-${stem}-hover)`,
    soft: `var(--chat-${stem}-soft)`,
    edge: `var(--chat-${stem}-edge)`,
    focus: `var(--chat-${stem}-focus)`,
  }
}
