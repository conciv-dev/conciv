export const THREAD_COLUMN =
  'w-full [[data-chat-width=wide]_&]:max-w-[62rem] [[data-chat-width=centered]_&]:max-w-[46rem] [[data-chat-width=focused]_&]:max-w-[30.5rem] px-chat-inset'

export const TURN_MEASURE =
  'w-full max-w-[max(68ch,_86cqi)] [[data-chat-width=wide]_&]:max-w-none [[data-chat-width=centered]_&]:max-w-none [[data-chat-width=focused]_&]:max-w-none'

export const TURN_INDENT = '[[data-thread-list]_&]:ps-chat-gutter'

export const TURN_FRAME = 'flex flex-col gap-1.5'

export const TURN_SPACED_FRAME = `${TURN_FRAME} [[data-thread-list]_&]:pt-[var(--chat-turn-gap)]`

export const TURN_JOINED_FRAME = `${TURN_FRAME} [[data-thread-list]_&]:pt-1`

export const USER_ROOT = `${TURN_FRAME} min-w-0 self-stretch`

export const PROMPT_ROOT = `relative flex items-start gap-0 min-w-0 self-stretch anim-rise-quick ${TURN_MEASURE}`

export const PROMPT_NOTES_ROW = `${PROMPT_ROOT} ${TURN_INDENT}`

export const PROMPT_GUTTER =
  'flex-none select-none w-[var(--chat-trace-gutter)] text-sm leading-normal font-mono color-primary'

export const PROMPT_BODY = 'flex flex-1 flex-col gap-2 min-w-0'

export const PROMPT_TEXT = 'min-w-0 whitespace-pre-wrap wrap-anywhere text-sm leading-normal font-mono color-base'

export const PROMPT_TIME = 'flex-none self-start text-end tabular-nums text-xs leading-loose font-mono color-faint'

export const ASSISTANT_ROOT = `${TURN_FRAME} min-w-0 color-base self-stretch relative anim-rise-quick ${TURN_MEASURE}`

export const ANSWER_ROW = `flex min-w-0 w-full ${TURN_INDENT}`

export const GROUP_ROW = 'min-w-0'

export const GROUP_ROW_JOINED = `${GROUP_ROW} [[data-thread-list]_&]:ps-[var(--chat-trace-content)]`

export const ANSWER_ACTION_ROW = `flex items-start h-6 min-w-0 ${TURN_INDENT}`

export const ANSWER_CONTENT = 'flex-1 min-w-0 text-sm leading-relaxed color-base'

export const ANSWER_CONTENT_SETTLED = `${ANSWER_CONTENT} text-pretty`
