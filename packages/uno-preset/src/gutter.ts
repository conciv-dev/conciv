import type {Rule} from 'unocss'

const CHAT_GUTTER = 'var(--chat-trace-gutter)'

const TRACE_CONTENT = 'var(--chat-trace-content)'

const MARK = 'var(--chat-mark)'

const MARK_DOT = 'var(--chat-mark-dot)'

const TURN_GAP = 'var(--chat-turn-gap)'

const SIDES = [
  ['p', 'padding'],
  ['ps', 'padding-inline-start'],
] as const

export const gutterRules: Rule[] = [
  ...SIDES.map(([prefix, property]): Rule => [`${prefix}-chat-gutter`, {[property]: CHAT_GUTTER}]),
  ['w-chat-gutter', {width: CHAT_GUTTER}],
  ['ps-chat-trace-content', {'padding-inline-start': TRACE_CONTENT}],
  ['w-chat-mark', {width: MARK}],
  ['size-chat-mark', {width: MARK, height: MARK}],
  ['size-chat-mark-dot', {width: MARK_DOT, height: MARK_DOT}],
  ['start-chat-mark', {'inset-inline-start': MARK}],
  ['start-chat-gutter', {'inset-inline-start': CHAT_GUTTER}],
  ['gap-chat-turn', {gap: TURN_GAP}],
  ['pt-chat-turn', {'padding-top': TURN_GAP}],
  ['h-chat-turn', {height: TURN_GAP}],
]
