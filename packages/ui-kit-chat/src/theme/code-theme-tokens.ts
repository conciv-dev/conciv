import {createCSSVariablesTheme, type DiffsTheme} from '@conciv/solid-diffs'

export const CODE_THEME_NAME = 'conciv-code'

const VARIABLE_DEFAULTS: Record<string, string> = {
  foreground: '#b9b2b0',
  background: '#121115',
  'ansi-black': '#4a4548',
  'ansi-green': '#6fbf8b',
  'ansi-red': '#d98070',
  'ansi-blue': '#c9a86a',
  'ansi-yellow': '#c9a86a',
  'ansi-magenta': '#c9857f',
  'ansi-cyan': '#8fb4b0',
  'ansi-white': '#ded8d4',
  'ansi-bright-black': '#6b666b',
  'ansi-bright-green': '#8fd6a6',
  'ansi-bright-red': '#e59a8c',
  'ansi-bright-blue': '#d8bd8a',
  'ansi-bright-yellow': '#d8bd8a',
  'ansi-bright-magenta': '#d89d97',
  'ansi-bright-cyan': '#a8ccc8',
  'ansi-bright-white': '#f0ebe8',
}

export const CODE_THEME_OPTIONS = {
  name: CODE_THEME_NAME,
  variablePrefix: '--shiki-',
  variableDefaults: VARIABLE_DEFAULTS,
  fontStyle: true,
}

export function concivCodeTheme(): DiffsTheme {
  return createCSSVariablesTheme(CODE_THEME_OPTIONS)
}
