export const THREAD_COLUMN_CLASS =
  'w-full [[data-chat-width=wide]_&]:max-w-[62rem] [[data-chat-width=centered]_&]:max-w-[46rem] [[data-chat-width=focused]_&]:max-w-[30.5rem] px-chat-inset'

export const TURN_MEASURE_CLASS =
  'w-full max-w-[max(68ch,86cqi)] [[data-chat-width=wide]_&]:max-w-none [[data-chat-width=centered]_&]:max-w-none [[data-chat-width=focused]_&]:max-w-none'

export const TURN_INDENT_CLASS = '[[data-thread-list]_&]:ps-chat-gutter'

export const TURN_FRAME_CLASS = 'flex flex-col gap-1.5'

export const TURN_SPACED_FRAME_CLASS = `${TURN_FRAME_CLASS} [[data-thread-list]_&]:pt-[var(--chat-turn-gap)]`

export const TURN_JOINED_FRAME_CLASS = `${TURN_FRAME_CLASS} [[data-thread-list]_&]:pt-1`

export const USER_ROOT_CLASS = 'flex flex-col gap-1.5 min-w-0 self-stretch'

export const PROMPT_ROOT_CLASS = `relative flex items-start gap-0 min-w-0 self-stretch anim-msg ${TURN_MEASURE_CLASS}`

export const PROMPT_NOTES_ROW_CLASS = `${PROMPT_ROOT_CLASS} ${TURN_INDENT_CLASS}`

export const PROMPT_GUTTER_CLASS =
  'flex-none select-none w-[var(--chat-trace-gutter)] text-sm leading-normal font-mono color-primary'

export const PROMPT_BODY_CLASS = 'flex flex-1 flex-col gap-2 min-w-0'

export const PROMPT_TEXT_CLASS = 'min-w-0 whitespace-pre-wrap wrap-anywhere text-sm leading-normal font-mono color-base'

export const PROMPT_TIME_CLASS =
  'flex-none self-start text-end tabular-nums text-xs leading-loose font-mono color-faint'

export const ASSISTANT_ROOT_CLASS = `flex flex-col gap-1.5 min-w-0 color-base self-stretch relative anim-msg ${TURN_MEASURE_CLASS}`

export const ANSWER_ROW_CLASS = `flex min-w-0 w-full ${TURN_INDENT_CLASS}`

export const GROUP_ROW_CLASS = 'min-w-0'

export const GROUP_ROW_JOINED_CLASS = `${GROUP_ROW_CLASS} [[data-thread-list]_&]:ps-[var(--chat-trace-content)]`

export const ANSWER_ACTION_ROW_CLASS = `flex items-start h-6 min-w-0 ${TURN_INDENT_CLASS}`

export const MARKDOWN_PROSE_CLASS = 'prose-chat [&>[data-code-surface]]:[margin-block:calc(var(--spacing)*2)]'

export const MARKDOWN_COMPACT_CLASS = 'chat-markdown-compact'

export const ANSWER_CONTENT_CLASS = 'flex-1 min-w-0 text-base leading-relaxed color-base'

export const ANSWER_CONTENT_SETTLED_CLASS = 'flex-1 min-w-0 text-base leading-relaxed text-pretty color-base'
