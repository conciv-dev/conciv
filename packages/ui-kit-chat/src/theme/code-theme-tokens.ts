import {createCSSVariablesTheme, type DiffsTheme} from '@conciv/solid-diffs'

export const CODE_THEME_NAME = 'conciv-code'

const VARIABLE_DEFAULTS: Record<string, string> = {
  foreground: 'var(--chat-text)',
  background: 'var(--chat-sunken)',
  'ansi-black': 'var(--chat-text-muted)',
  'ansi-green': 'var(--chat-success-text)',
  'ansi-red': 'var(--chat-danger-text)',
  'ansi-blue': 'var(--chat-syntax-constant)',
  'ansi-yellow': 'var(--chat-warn-text)',
  'ansi-magenta': 'var(--chat-accent-text)',
  'ansi-cyan': 'var(--chat-syntax-constant)',
  'ansi-white': 'var(--chat-text)',
  'ansi-bright-black': 'var(--chat-text-muted)',
  'ansi-bright-green': 'var(--chat-success-text)',
  'ansi-bright-red': 'var(--chat-danger-text)',
  'ansi-bright-blue': 'var(--chat-syntax-constant)',
  'ansi-bright-yellow': 'var(--chat-warn-text)',
  'ansi-bright-magenta': 'var(--chat-accent-text)',
  'ansi-bright-cyan': 'var(--chat-syntax-constant)',
  'ansi-bright-white': 'var(--chat-text)',
}

const CODE_THEME_OPTIONS = {
  name: CODE_THEME_NAME,
  variablePrefix: '--shiki-',
  variableDefaults: VARIABLE_DEFAULTS,
  fontStyle: true,
}

export function concivCodeTheme(): DiffsTheme {
  return createCSSVariablesTheme(CODE_THEME_OPTIONS)
}
