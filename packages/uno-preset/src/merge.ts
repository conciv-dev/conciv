import type {ConfigExtension, DefaultThemeGroupIds} from 'tailwind-merge'
import {isValueRule, type RuleDefinition} from './define-rule.js'
import {ruleDefinitions} from './rules.js'
import {transitionShortcuts} from './motion.js'
import {controls, layers, shadows} from './shortcuts.js'

const isAnyValue = (): boolean => true
const isDecimal = (value: string): boolean => /^\d+(?:\.\d+)?$/.test(value)
const isUnitValue = (value: string): boolean => /^\d+(?:\.\d+)?(?:%|[a-z]+)$/.test(value)
const isVariableShorthand = (value: string): boolean => value.startsWith('$')

const shortcutValues = (map: Record<string, string>, prefix: string, keep: (expansion: string) => boolean) =>
  Object.entries(map)
    .filter(([name, expansion]) => name.startsWith(prefix) && keep(expansion))
    .map(([name]) => name.slice(prefix.length))

const wind4Aliases = {
  'text-color': [{color: [isAnyValue]}],
  leading: [{leading: ['inherit', 'chat', 'chat-gutter']}],
  tracking: [{tracking: ['chat-caps']}],
  rounded: [{rounded: ['pill', isDecimal]}],
  content: [{content: ['empty']}],
  h: [{h: [isUnitValue]}],
  w: [{w: [isVariableShorthand]}],
  'max-h': [{'max-h': [isUnitValue]}],
  'max-w': [{'max-w': [isUnitValue, isVariableShorthand]}],
  'min-w': [{'min-w': [isVariableShorthand]}],
  top: [{top: [isVariableShorthand]}],
  left: [{left: [isVariableShorthand]}],
  'stroke-cap': [{'stroke-cap': ['round']}],
  'border-style-s': [{'border-s': ['solid']}],
}

function readRuleClass(rule: RuleDefinition) {
  if (!isValueRule(rule)) return rule.name
  const value = new RegExp(`^(?:${rule.value})$`)
  return {[rule.name]: [(candidate: string) => value.test(candidate)]}
}

export const mergeConfig: ConfigExtension<string, DefaultThemeGroupIds> = {
  override: {conflictingClassGroups: {'font-size': []}},
  extend: {
    classGroups: {
      ...wind4Aliases,
      ...Object.fromEntries(ruleDefinitions.map((rule) => [rule.name, [readRuleClass(rule)]])),
      trans: transitionShortcuts,
      shadow: [
        {shadow: shortcutValues({...controls, ...shadows}, 'shadow-', (expansion) => !expansion.startsWith('ring'))},
      ],
      z: [{z: shortcutValues(layers, 'z-', () => true)}],
    },
    conflictingClassGroups: Object.fromEntries(ruleDefinitions.map((rule) => [rule.name, [...rule.replaces]])),
  },
}
