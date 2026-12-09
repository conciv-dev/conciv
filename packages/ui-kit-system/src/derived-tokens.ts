import {MIN_DELAY} from '@conciv/types/min-delay'

export type DerivedTokenDefinition = {value: string; description: string}

function textBorder(light: string, dark: string): string {
  return `light-dark(color-mix(in oklch, var(--chat-text) ${light}, transparent), color-mix(in oklch, var(--chat-text) ${dark}, transparent))`
}

function solidHover(anchor: string): DerivedTokenDefinition {
  return {
    value: `light-dark(color-mix(in oklch, var(--${anchor}), black 30%), color-mix(in oklch, var(--${anchor}), white 30%))`,
    description: `A solid ${anchor.slice('chat-'.length)} fill on hover: darker in light, lighter in dark, so chat-on-color only gains contrast.`,
  }
}

function softTint(anchor: string): string {
  return `color-mix(in oklch, var(--${anchor}) 12%, transparent)`
}

export const DERIVED_COLOR_TOKENS: Record<string, DerivedTokenDefinition> = {
  'chat-fill': {
    value: 'color-mix(in oklch, var(--chat-text) 6%, transparent)',
    description: 'Hover on a row or button.',
  },
  'chat-fill-strong': {
    value: 'color-mix(in oklch, var(--chat-text) 11%, transparent)',
    description: 'Pressed, selected, active.',
  },
  'chat-border': {
    value: textBorder('23.5%', '19.5%'),
    description: 'Every default edge and divider: cards, tables, code blocks, separators, rails.',
  },
  'chat-border-strong': {
    value: textBorder('38.5%', '31.5%'),
    description: 'Emphasized edges: hovered fields, rail glyphs, perforation.',
  },
  'chat-border-control': {
    value: textBorder('48.5%', '41%'),
    description: 'The edge of an input, checkbox, radio or switch track: anything you must find to use it.',
  },
  'chat-accent-hover': solidHover('chat-accent'),
  'chat-danger-hover': solidHover('chat-danger'),
  'chat-success-hover': solidHover('chat-success'),
  'chat-warn-hover': solidHover('chat-warn'),
  'chat-accent-soft': {value: softTint('chat-accent'), description: 'Tinted accent background, and text selection.'},
  'chat-danger-soft': {value: softTint('chat-danger'), description: 'Tinted error background.'},
  'chat-success-soft': {value: softTint('chat-success'), description: 'Tinted success background.'},
  'chat-warn-soft': {value: softTint('chat-warn'), description: 'Tinted warning background.'},
}

export const DERIVED_TOKENS: Record<string, DerivedTokenDefinition> = {
  ...DERIVED_COLOR_TOKENS,
  'chat-duration-fast': {
    value: 'calc(var(--chat-duration-normal) * 0.6)',
    description: 'Quick feedback duration for hover and press, three fifths of the normal duration.',
  },
  'chat-show-delay': {
    value: `${MIN_DELAY.ms}ms`,
    description: 'How long a loader waits before it shows, so work that settles sooner shows none.',
  },
  'chat-shadow': {value: 'var(--chat-shadow-sm)', description: 'Resting elevation for a card or control.'},
  'chat-shadow-hover': {value: 'var(--chat-shadow-lg)', description: 'Raised elevation for a hovered card or control.'},
}

export const LEGACY_TOKENS: Record<string, string> = {
  'chat-bg': 'var(--chat-canvas)',
  'chat-ground': 'var(--chat-canvas)',
  'chat-panel': 'var(--chat-surface)',
  'chat-panel-sunk': 'var(--chat-surface)',
  'chat-rail-bg': 'var(--chat-surface)',
  'chat-statusbar-bg': 'var(--chat-surface)',
  'chat-glass': 'var(--chat-raised)',
  'chat-frame-bg': 'var(--chat-sunken)',
  'chat-queue-bg': 'var(--chat-sunken)',
  'chat-fill-soft': 'var(--chat-fill)',
  'chat-text-hi': 'var(--chat-text)',
  'chat-prompt': 'var(--chat-text)',
  'chat-target': 'var(--chat-text)',
  'chat-body-settled': 'var(--chat-text)',
  'chat-summary': 'var(--chat-text)',
  'chat-perm-path': 'var(--chat-text)',
  'chat-code': 'var(--chat-text)',
  'chat-text-2': 'var(--chat-text-secondary)',
  'chat-action': 'var(--chat-text-secondary)',
  'chat-affordance': 'var(--chat-text-secondary)',
  'chat-frame-text': 'var(--chat-text-secondary)',
  'chat-mono-lift': 'var(--chat-text-secondary)',
  'chat-text-3': 'var(--chat-text-muted)',
  'chat-dim': 'var(--chat-text-muted)',
  'chat-microlabel': 'var(--chat-text-muted)',
  'chat-faint': 'var(--chat-text-muted)',
  'chat-hint': 'var(--chat-text-muted)',
  'chat-agent': 'var(--chat-text-muted)',
  'chat-glyph': 'var(--chat-border-strong)',
  'chat-separator': 'var(--chat-border-strong)',
  'chat-perforation': 'var(--chat-border-strong)',
  'chat-code-path': 'var(--chat-accent-text)',
  'chat-line': 'var(--chat-border)',
  'chat-line-soft': 'var(--chat-border)',
  'chat-frame-line': 'var(--chat-border)',
  'chat-line-2': 'var(--chat-border-strong)',
  'chat-accent-hi': 'var(--chat-accent-text)',
  'chat-accent-link': 'var(--chat-accent-text)',
  'chat-accent-08': 'var(--chat-accent-soft)',
  'chat-accent-20': 'var(--chat-accent-soft)',
  'chat-accent-line': 'var(--chat-border)',
  'chat-danger-line': 'var(--chat-danger)',
  'chat-frame-line-error': 'var(--chat-danger)',
  'chat-frame-text-error': 'var(--chat-danger-text)',
  'chat-perm-bg': 'var(--chat-warn-soft)',
  'chat-perm-chip-bg': 'var(--chat-warn-soft)',
  'chat-perm-line': 'var(--chat-border)',
  'chat-perm-label': 'var(--chat-warn-text)',
  'chat-status-running': 'var(--chat-accent)',
  'chat-status-waiting': 'var(--chat-warn)',
  'chat-status-failed': 'var(--chat-danger)',
  'chat-status-done': 'var(--chat-success)',
  'chat-on-accent': 'var(--chat-on-color)',
  'chat-on-status': 'var(--chat-on-color)',
  'chat-selection-bg': 'var(--chat-accent-soft)',
}
