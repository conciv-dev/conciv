import presetWind4, {type Theme} from '@unocss/preset-wind4'
import {fileURLToPath} from 'node:url'
import {toEscapedSelector, type CSSEntry, type Preflight, type Preset, type Rule, type UserConfig} from 'unocss'
import {colors, colorShortcuts, theme, variablePrefix} from './theme.js'
import {motion} from './motion.js'
import {typography} from './typography.js'
import {controls, effects, layers, shadows, shortcuts} from './shortcuts.js'
import {ruleDefinitions} from './rules.js'
import {isValueRule, type RuleDefinition} from './define-rule.js'
import {svgVariant} from './variants.js'
import {blocklist} from './blocklist.js'

function toUnoRule(rule: RuleDefinition): Rule<Theme> {
  if (isValueRule(rule)) {
    return [
      new RegExp(`^${rule.name}-(${rule.value})$`),
      ([, value = ''], {rawSelector}) => rule.css(value, toEscapedSelector(rawSelector)),
    ]
  }
  const css = rule.css
  if (typeof css !== 'function') return [rule.name, css]
  return [new RegExp(`^${rule.name}$`), (_match, {rawSelector}) => css(toEscapedSelector(rawSelector))]
}

export const rules = ruleDefinitions.map(toUnoRule)

const registeredProperties: Preflight = {
  getCSS: () => `
@property --fold {syntax: '<number>'; inherits: true; initial-value: 0;}
@property --loader-angle-a {syntax: '<angle>'; inherits: false; initial-value: 0deg;}
@property --loader-angle-b {syntax: '<angle>'; inherits: false; initial-value: 0deg;}
@property --loader-angle-c {syntax: '<angle>'; inherits: false; initial-value: 180deg;}
@property --loader-angle-d {syntax: '<angle>'; inherits: false; initial-value: 270deg;}
`,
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
    ],
    rules,
    variants: [svgVariant],
    preflights: plugin
      ? []
      : [
          registeredProperties,
          {
            getCSS: () =>
              ':where(svg.lucide){width:var(--icon-size,1em);height:var(--icon-size,1em);margin-block:calc((1lh - var(--icon-size,1em)) / 2);vertical-align:top;}',
          },
        ],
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
      ...layers,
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
