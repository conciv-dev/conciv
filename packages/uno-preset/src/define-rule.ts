import type {DefaultClassGroupIds} from 'tailwind-merge'
import type {CSSObject} from 'unocss'

interface RuleShape {
  readonly name: string
  readonly replaces: readonly DefaultClassGroupIds[]
}

interface StaticRule extends RuleShape {
  readonly css: CSSObject | ((selector: string) => string)
}

interface ValueRule extends RuleShape {
  readonly value: string
  readonly css: (value: string, selector: string) => CSSObject | string
}

export type RuleDefinition = StaticRule | ValueRule

export function defineRule(rule: ValueRule): ValueRule
export function defineRule(rule: StaticRule): StaticRule
export function defineRule(rule: RuleDefinition): RuleDefinition {
  return rule
}

export function isValueRule(rule: RuleDefinition): rule is ValueRule {
  return 'value' in rule
}
