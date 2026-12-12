import {fileURLToPath} from 'node:url'
import presetWind4, {type Theme} from '@unocss/preset-wind4'
import {mergeDeep, type Preflight, type Preset, type UserConfig} from 'unocss'
import {blocklist} from './blocklist.js'
import {colors, colorShortcuts} from './colors.js'
import {animationEaseAfterWind4, loaderAngles, motion} from './motion.js'
import {opticalInset, rules} from './rules.js'
import {shortcuts} from './shortcuts.js'
import {theme, variablePrefix, zLayers} from './theme.js'
import {proseShortcuts, typography} from './typography.js'

const registeredProperties = [...loaderAngles, opticalInset]

const propertyPreflight: Preflight = {
  getCSS: () => registeredProperties.map(propertyRule).join('\n'),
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
      presetWind4({preflights: {reset: false, theme: !plugin}, variablePrefix, dark: 'class'}),
      typography,
      animationEaseAfterWind4(theme.ease),
    ],
    rules,
    preflights: plugin ? [] : [propertyPreflight],
    separators: [':'],
    postprocess: (util) => ({...util, noMerge: true}),
    blocklist: options.blocklist === false ? [] : blocklist,
    extendTheme: (base) => ({...mergeDeep(base, theme), colors}),
    shortcuts: {...colorShortcuts, ...proseShortcuts, ...shortcuts, ...zLayers, ...motion},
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

function propertyRule(property: (typeof registeredProperties)[number]): string {
  return `@property ${property.name} {\n  syntax: '${property.syntax}';\n  inherits: ${property.inherits};\n  initial-value: ${property.initial};\n}`
}
