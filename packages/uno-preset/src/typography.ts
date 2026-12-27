import presetTypography from '@unocss/preset-typography'
import {variablePrefix} from './theme.js'

const proseColors = {
  body: 'inherit',
  headings: 'inherit',
  bold: 'inherit',
  code: 'inherit',
  kbd: 'inherit',
  'pre-code': 'inherit',
  bullets: 'currentColor',
  counters: 'currentColor',
  lead: 'var(--chat-text-secondary)',
  links: 'var(--chat-accent-text)',
  quotes: 'var(--chat-text-secondary)',
  captions: 'var(--chat-text-muted)',
  'quote-borders': 'var(--chat-border-strong)',
  hr: 'var(--chat-border)',
  'th-borders': 'var(--chat-border-strong)',
  'td-borders': 'var(--chat-border)',
  'pre-bg': 'var(--chat-sunken)',
}

const proseVariables = Object.fromEntries(
  Object.entries(proseColors).map(([element, color]) => [`--${variablePrefix}prose-${element}`, color]),
)

export const typography = presetTypography({
  cssExtend: {
    ...proseVariables,
    p: {margin: '0 0 0.5rem'},
    'ul,ol': {margin: '0 0 0.5rem', 'padding-left': '1.25rem'},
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
      margin: '0 0 0.5rem',
      'padding-left': '0.625rem',
      'border-left': '2px solid var(--chat-border-strong)',
      color: 'var(--chat-text-secondary)',
      'font-style': 'normal',
      'font-weight': '400',
    },
    pre: {
      margin: '0.5rem 0',
      padding: '0.625rem 0.75rem',
      'border-radius': '0.5625rem',
      'font-size': '0.75rem',
      'line-height': '1.5',
    },
    kbd: {'box-shadow': 'none'},
    'code::before': {content: 'none'},
    'code::after': {content: 'none'},
    code: {
      'background-color': 'var(--chat-fill-strong)',
      padding: '1px 5px',
      'border-radius': '5px',
      'font-weight': '400',
      'overflow-wrap': 'anywhere',
    },
    'pre code': {'background-color': 'transparent', padding: '0', 'font-size': 'inherit'},
  },
})
