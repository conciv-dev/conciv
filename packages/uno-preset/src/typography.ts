import presetTypography from '@unocss/preset-typography'
import type {StaticShortcutMap} from 'unocss'
import {neutralColors, statusTextColors} from './colors.js'
import {variablePrefix} from './theme.js'

const PARAGRAPH_GAP = '0 0 0.5rem'

const BLOCK_GAP = '0.5rem 0'

const proseColors = {
  body: 'inherit',
  headings: 'inherit',
  bold: 'inherit',
  code: 'inherit',
  kbd: 'inherit',
  'pre-code': 'inherit',
  bullets: 'currentColor',
  counters: 'currentColor',
  lead: skin(neutralColors.color.muted),
  links: skin(statusTextColors.primary),
  quotes: skin(neutralColors.color.muted),
  captions: skin(neutralColors.color.faint),
  'quote-borders': skin(neutralColors.border.strong),
  hr: skin(neutralColors.border.base),
  'th-borders': skin(neutralColors.border.strong),
  'td-borders': skin(neutralColors.border.base),
  'pre-bg': skin(neutralColors.bg.sunken),
}

export const typography = presetTypography({
  cssExtend: {
    ...Object.fromEntries(
      Object.entries(proseColors).map(([element, color]) => [`--${variablePrefix}prose-${element}`, color]),
    ),
    'max-width': 'none',
    'line-height': '1.45',
    p: {margin: PARAGRAPH_GAP},
    'ul,ol': {margin: PARAGRAPH_GAP, 'padding-left': '1.25rem'},
    li: {margin: '0.125rem 0', 'padding-left': '0'},
    'h1,h2,h3,h4,h5,h6': {
      margin: '0.75rem 0 0.375rem',
      'font-weight': '600',
      'letter-spacing': '-0.01em',
      'line-height': '1.3',
    },
    h1: {'font-size': '1.15em'},
    h2: {'font-size': '1.07em'},
    h3: {'font-size': '1em'},
    blockquote: {
      margin: PARAGRAPH_GAP,
      'padding-left': '0.625rem',
      'border-left-width': '2px',
      'border-left-style': 'solid',
      'font-style': 'normal',
      'font-weight': '400',
    },
    pre: {
      margin: BLOCK_GAP,
      padding: '0.625rem 0.75rem',
      'border-radius': 'var(--radius-lg)',
      'font-size': '0.75rem',
      'line-height': '1.5',
    },
    '[data-code-surface]': {margin: BLOCK_GAP},
    kbd: {'box-shadow': 'none'},
    'code::before': {content: 'none'},
    'code::after': {content: 'none'},
    code: {
      'background-color': skin(neutralColors.bg.active),
      padding: '1px 5px',
      'border-radius': 'var(--radius-sm)',
      'font-weight': '400',
      'overflow-wrap': 'anywhere',
    },
    'pre code': {'background-color': 'transparent', padding: '0', 'font-size': 'inherit'},
  },
})

export const proseShortcuts = {
  'prose-chat': 'prose-default prose-sm break-anywhere [&>:first-child]:mt-0 [&>:last-child]:mb-0',
} satisfies StaticShortcutMap

function skin(variable: string): string {
  return `var(--${variable})`
}
