import presetWind4, {type Theme} from '@unocss/preset-wind4'
import {fileURLToPath} from 'node:url'
import type {CSSEntry, Preflight, Preset, UserConfig} from 'unocss'
import {colors, colorShortcuts} from './colors.js'
import {theme, variablePrefix} from './theme.js'
import {shadows} from './shadow.js'
import {motion} from './motion.js'
import {effects} from './effects.js'
import {typography} from './typography.js'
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

export {DENSITY_CLASS} from './density.js'

const animationEase: Preset<Theme> = {
  name: '@internal/uno-preset/animation-ease',
  rules: [
    [
      /^animate-ease-(.+)$/,
      ([, key], {theme}) =>
        key && theme.ease?.[key] ? {'animation-timing-function': `var(--ease-${key})`} : undefined,
    ],
  ],
}

const foldProperty: Preflight = {
  getCSS: () => "@property --fold {\n  syntax: '<number>';\n  inherits: true;\n  initial-value: 0;\n}",
}

function dropTokenVariable(entry: CSSEntry): void {
  if (entry[1] === `var(${entry[0]})`) entry[1] = undefined
}

export interface PresetConcivOptions {
  readonly sheet?: 'app' | 'plugin'
  readonly blocklist?: boolean
}

export function presetConciv(options: PresetConcivOptions = {}): Preset<Theme> {
  const plugin = options.sheet === 'plugin'

  return {
    name: '@internal/uno-preset',

    presets: [
      presetWind4({
        preflights: {reset: false, theme: plugin ? false : {mode: true, process: dropTokenVariable}},
        variablePrefix,
        dark: 'class',
      }),
      typography,
      animationEase,
    ],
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
    preflights: plugin ? [] : [loaderPreflight, foldProperty],
    separators: [':'],
    postprocess: (util) => ({...util, noMerge: true}),
    blocklist: options.blocklist === false ? [] : blocklist,
    theme,
    extendTheme: (base) => ({
      ...base,
      colors,
      radius: {...base.radius, ...theme.radius},
      font: {...base.font, ...theme.font},
      ease: {...base.ease, ...theme.ease},
      shadow: {...base.shadow, ...theme.shadow},
      text: {...base.text, ...theme.text},
    }),
    shortcuts: {
      ...colorShortcuts,
      ...shortcuts,
      ...controls,
      ...motion,
      ...effects,
      ...shadows,
      ...trace,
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
