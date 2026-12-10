import {MIN_DELAY} from '@conciv/types/min-delay'

export type DerivedTokenDefinition = {value: string; description: string}

function textBorder(light: string, dark: string): string {
  return `light-dark(color-mix(in oklch, var(--chat-text) ${light}, transparent), color-mix(in oklch, var(--chat-text) ${dark}, transparent))`
}

function solidHover(anchor: string): DerivedTokenDefinition {
  return {
    value: `light-dark(color-mix(in oklch, var(--${anchor}), black 30%), color-mix(in oklch, var(--${anchor}), white 30%))`,
    description: `A solid ${anchor.slice('chat-'.length)} fill on hover: darker in light, lighter in dark, so color-inverted text only gains contrast.`,
  }
}

function tint(anchor: string, amount: string): string {
  return `color-mix(in oklch, var(--${anchor}) ${amount}, transparent)`
}

function softTint(anchor: string): string {
  return tint(anchor, '12%')
}

function focusTint(anchor: string): DerivedTokenDefinition {
  return {value: tint(anchor, '40%'), description: 'The focus outline.'}
}

function edgeTint(anchor: string): DerivedTokenDefinition {
  return {value: tint(anchor, '75%'), description: 'An active, selected or focused edge.'}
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
  'chat-accent-edge': edgeTint('chat-accent'),
  'chat-danger-edge': edgeTint('chat-danger'),
  'chat-success-edge': edgeTint('chat-success'),
  'chat-warn-edge': edgeTint('chat-warn'),
  'chat-accent-focus': focusTint('chat-accent'),
  'chat-danger-focus': focusTint('chat-danger'),
  'chat-success-focus': focusTint('chat-success'),
  'chat-warn-focus': focusTint('chat-warn'),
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
