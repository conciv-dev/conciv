import type {Theme} from '@unocss/preset-wind4'
import presetWind4 from '@unocss/preset-wind4'
import {fileURLToPath} from 'node:url'
import type {Preset, UserConfig} from 'unocss'
import {colors, colorShortcuts} from './colors.js'
import {theme, variablePrefix, radius, font, text} from './theme.js'
import {fab} from './fab.js'
import {shadows} from './shadow.js'
import {motion, ease} from './motion.js'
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
    theme,
    extendTheme: (base) => ({
      ...base,
      colors,
      radius: {...base.radius, ...radius},
      font: {...base.font, ...font},
      text: {...base.text, ...text},
      ease: {...base.ease, ...ease},
    }),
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
