import type {Rule} from 'unocss'

const CHAT_GUTTER = 'var(--chat-trace-gutter)'

const TRACE_CONTENT = 'var(--chat-trace-content)'

const MARK = 'var(--chat-mark)'

const MARK_DOT = 'var(--chat-mark-dot)'

const SIDES = [
  ['p', 'padding'],
  ['ps', 'padding-inline-start'],
] as const

export const gutterRules: Rule[] = [
  ...SIDES.map(([prefix, property]): Rule => [`${prefix}-chat-gutter`, {[property]: CHAT_GUTTER}]),
  ['ps-chat-trace-content', {'padding-inline-start': TRACE_CONTENT}],
  ['w-chat-mark', {width: MARK}],
  ['size-chat-mark', {width: MARK, height: MARK}],
  ['size-chat-mark-dot', {width: MARK_DOT, height: MARK_DOT}],
]
