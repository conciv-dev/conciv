import type {Rule} from 'unocss'

const CHAT_INSET = 'calc(var(--spacing) * var(--chat-inset-step))'

const SIDES = [
  ['px', 'padding-inline'],
  ['ps', 'padding-inline-start'],
  ['pe', 'padding-inline-end'],
] as const

export const insetRules: Rule[] = SIDES.map(([prefix, property]) => [`${prefix}-chat-inset`, {[property]: CHAT_INSET}])
