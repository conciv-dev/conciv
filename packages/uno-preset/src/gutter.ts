import type {Rule} from 'unocss'

const CHAT_GUTTER = 'var(--chat-trace-gutter)'

const SIDES = [
  ['p', 'padding'],
  ['ps', 'padding-inline-start'],
] as const

export const gutterRules: Rule[] = SIDES.map(([prefix, property]): Rule => [
  `${prefix}-chat-gutter`,
  {[property]: CHAT_GUTTER},
])
