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
  'chat-canvas': 'var(--chat-canvas)',
  'chat-surface': 'var(--chat-surface)',
  'chat-raised': 'var(--chat-raised)',
  'chat-sunken': 'var(--chat-sunken)',
  'chat-backdrop': 'var(--chat-backdrop)',
  'chat-text': 'var(--chat-text)',
  'chat-text-secondary': 'var(--chat-text-secondary)',
  'chat-text-muted': 'var(--chat-text-muted)',
  'chat-accent': 'var(--chat-accent)',
  'chat-danger': 'var(--chat-danger)',
  'chat-success': 'var(--chat-success)',
  'chat-warn': 'var(--chat-warn)',
  'chat-accent-text': 'var(--chat-accent-text)',
  'chat-danger-text': 'var(--chat-danger-text)',
  'chat-success-text': 'var(--chat-success-text)',
  'chat-warn-text': 'var(--chat-warn-text)',
  'chat-on-color': 'var(--chat-on-color)',
  'chat-syntax-function': 'var(--chat-syntax-function)',
  'chat-syntax-constant': 'var(--chat-syntax-constant)',
  'chat-fill': 'var(--chat-fill)',
  'chat-fill-strong': 'var(--chat-fill-strong)',
  'chat-border': 'var(--chat-border)',
  'chat-border-strong': 'var(--chat-border-strong)',
  'chat-border-control': 'var(--chat-border-control)',
  'chat-accent-hover': 'var(--chat-accent-hover)',
  'chat-danger-hover': 'var(--chat-danger-hover)',
  'chat-success-hover': 'var(--chat-success-hover)',
  'chat-warn-hover': 'var(--chat-warn-hover)',
  'chat-accent-soft': 'var(--chat-accent-soft)',
  'chat-danger-soft': 'var(--chat-danger-soft)',
  'chat-success-soft': 'var(--chat-success-soft)',
  'chat-warn-soft': 'var(--chat-warn-soft)',

  'chat-accent-hi': 'var(--chat-accent-hi)',
  'chat-accent-link': 'var(--chat-accent-link)',
  'chat-accent-08': 'var(--chat-accent-08)',
  'chat-accent-20': 'var(--chat-accent-20)',
  'chat-accent-line': 'var(--chat-accent-line)',

  'chat-panel': 'var(--chat-panel)',
  'chat-panel-sunk': 'var(--chat-panel-sunk)',
  'chat-glass': 'var(--chat-glass)',
  'chat-fill-soft': 'var(--chat-fill-soft)',

  'chat-text-hi': 'var(--chat-text-hi)',
  'chat-text-2': 'var(--chat-text-2)',
  'chat-text-3': 'var(--chat-text-3)',
  'chat-on-accent': 'var(--chat-on-accent)',

  'chat-agent': 'var(--chat-agent)',
  'chat-danger-line': 'var(--chat-danger-line)',
  'chat-dim': 'var(--chat-dim)',

  'chat-line': 'var(--chat-line)',
  'chat-line-2': 'var(--chat-line-2)',
  'chat-line-soft': 'var(--chat-line-soft)',

  'chat-read': 'color-mix(in oklch, var(--chat-accent) 30%, var(--chat-agent))',
  'chat-danger-10': 'color-mix(in oklch, var(--chat-danger) 10%, transparent)',
  'chat-danger-14': 'color-mix(in oklch, var(--chat-danger) 14%, transparent)',
  'chat-success-18': 'color-mix(in oklch, var(--chat-success) 18%, transparent)',
  'chat-warn-20': 'color-mix(in oklch, var(--chat-warn) 20%, transparent)',
  'chat-panel-60': 'color-mix(in srgb, var(--chat-panel) 60%, transparent)',

  'chat-status-running': 'var(--chat-status-running)',
  'chat-status-waiting': 'var(--chat-status-waiting)',
  'chat-status-failed': 'var(--chat-status-failed)',
  'chat-status-done': 'var(--chat-status-done)',
  'chat-on-status': 'var(--chat-on-status)',

  'chat-glyph': 'var(--chat-glyph)',
  'chat-target': 'var(--chat-target)',
  'chat-summary': 'var(--chat-summary)',
  'chat-prompt': 'var(--chat-prompt)',
  'chat-body-settled': 'var(--chat-body-settled)',
  'chat-action': 'var(--chat-action)',
  'chat-mono-lift': 'var(--chat-mono-lift)',
  'chat-microlabel': 'var(--chat-microlabel)',
  'chat-faint': 'var(--chat-faint)',
  'chat-hint': 'var(--chat-hint)',
  'chat-separator': 'var(--chat-separator)',
  'chat-affordance': 'var(--chat-affordance)',
  'chat-queue-bg': 'var(--chat-queue-bg)',

  'chat-frame-bg': 'var(--chat-frame-bg)',
  'chat-frame-line': 'var(--chat-frame-line)',
  'chat-frame-line-error': 'var(--chat-frame-line-error)',
  'chat-frame-text': 'var(--chat-frame-text)',
  'chat-frame-text-error': 'var(--chat-frame-text-error)',

  'chat-perm-bg': 'var(--chat-perm-bg)',
  'chat-perm-line': 'var(--chat-perm-line)',
  'chat-perm-chip-bg': 'var(--chat-perm-chip-bg)',
  'chat-perm-label': 'var(--chat-perm-label)',
  'chat-perm-path': 'var(--chat-perm-path)',

  'chat-rail-bg': 'var(--chat-rail-bg)',
  'chat-statusbar-bg': 'var(--chat-statusbar-bg)',
  'chat-ground': 'var(--chat-ground)',
  'chat-bg': 'var(--chat-bg)',
  'chat-perforation': 'var(--chat-perforation)',

  'chat-selection-bg': 'var(--chat-selection-bg)',
} satisfies Theme['colors']
