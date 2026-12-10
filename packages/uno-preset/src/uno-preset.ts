import type {Theme} from '@unocss/preset-wind4'
import presetWind4 from '@unocss/preset-wind4'
import presetTypography from '@unocss/preset-typography'
import {fileURLToPath} from 'node:url'
import {mergeDeep, type Preset, type UserConfig} from 'unocss'
import {colors, colorShortcuts} from './colors.js'
import {theme, variablePrefix} from './theme.js'
import {fab} from './fab.js'
import {shadows} from './shadow.js'
import {motion} from './motion.js'
import {effects} from './effects.js'
import {shortcuts} from './shortcuts.js'
import {controls, controlVariants} from './controls.js'
import {jsonTree} from './json-tree.js'
import {densityRules} from './density.js'
import {insetRules} from './inset.js'
import {gutterRules} from './gutter.js'
import {inThread, litRuler, deviceVariants} from './variants.js'
import {opticalRules} from './optical.js'
import {columnRules} from './column.js'
import {codeSurfaceRules} from './code-surface.js'
import {trace} from './trace.js'
import {chat, chatRules} from './chat.js'
import {loaderShortcuts, loaderRules, loaderPreflight} from './loader.js'
import {blocklist} from './blocklist.js'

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

const typography = presetTypography({
  cssExtend: {
    ...proseVariables,
    'max-width': 'none',
    'line-height': '1.45',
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

export {DENSITY_CLASS} from './density.js'
export {radius as chatRadius, font as chatFont} from './theme.js'
export {ease as chatEase} from './motion.js'

export interface PresetConcivOptions {
  readonly sheet?: 'app' | 'plugin'
  readonly blocklist?: boolean
}

export function presetConciv(options: PresetConcivOptions = {}): Preset<Theme> {
  const plugin = options.sheet === 'plugin'

  return {
    name: '@internal/uno-preset',

    presets: [presetWind4({preflights: {reset: false, theme: !plugin}, variablePrefix, dark: 'class'}), typography],
    rules: [
      jsonTree,
      ...densityRules,
      ...insetRules,
      ...gutterRules,
      ...opticalRules,
      ...columnRules,
      ...codeSurfaceRules,
      ...chatRules,
      ...loaderRules,
    ],
    variants: [inThread, litRuler, ...controlVariants, ...deviceVariants],
    preflights: plugin ? [] : [loaderPreflight],
    separators: [':'],
    postprocess: (util) => ({...util, noMerge: true}),
    blocklist: options.blocklist === false ? [] : blocklist,
    extendTheme: (base) => ({...mergeDeep(base, theme), colors}),
    shortcuts: {
      ...colorShortcuts,
      ...shortcuts,
      ...controls,
      ...motion,
      ...effects,
      ...shadows,
      ...trace,
      ...fab,
      ...chat,
      ...loaderShortcuts,
    },
  }
}

export function pluginSheetConfig(packageUrl: string): UserConfig {
  const source = fileURLToPath(new URL('src', packageUrl))
  const include = `${source}/**/*.{ts,tsx}`
  const exclude = `${source}/**/*.{test,spec,stories}.*`

  return {
    content: {
      pipeline: {include: [include], exclude: [exclude]},
      filesystem: [include, `!${exclude}`],
    },
    presets: [presetConciv({sheet: 'plugin'})],
  }
}
