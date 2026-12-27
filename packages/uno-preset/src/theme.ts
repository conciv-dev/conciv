import type {Theme} from '@unocss/preset-wind4'
import {leading} from '@unocss/preset-wind4/theme'
import type {StaticShortcutMap} from 'unocss'
import {animation} from './motion.js'
import {dataStates, ariaStates} from './variants.js'
import {container} from './panel.js'

export {shadows} from './shortcuts.js'

const statusStems = {primary: 'accent', error: 'danger', success: 'success', warning: 'warn'} as const

function statusColor(stem: string) {
  return {
    DEFAULT: `var(--chat-${stem})`,
    hover: `var(--chat-${stem}-hover)`,
    soft: `var(--chat-${stem}-soft)`,
    edge: `var(--chat-${stem}-edge)`,
    focus: `var(--chat-${stem}-focus)`,
  }
}

const statuses = Object.entries(statusStems)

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

export const statusTextColors = Object.fromEntries(statuses.map(([name, stem]) => [name, `chat-${stem}-text`]))

export const colorShortcuts = Object.fromEntries([
  ...Object.entries(neutralColors).flatMap(([utility, names]) =>
    Object.entries(names).map(([name, variable]) => [`${utility}-${name}`, `${utility}-$${variable}`]),
  ),
  ...Object.entries(statusTextColors).flatMap(([name, variable]) =>
    statusTextUtilities.map((utility) => [`${utility}-${name}`, `color-$${variable}`]),
  ),
]) satisfies StaticShortcutMap

export const statusColors = Object.fromEntries(
  statuses.map(([name, stem]): [string, ReturnType<typeof statusColor>] => [name, statusColor(stem)]),
)

export const colors = {
  ...statusColors,
  transparent: 'transparent',
  current: 'currentColor',
  inherit: 'inherit',
} satisfies Theme['colors']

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
