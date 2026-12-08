export const THREAD_COLUMN_CLASS = 'chat-column px-chat-inset'

export const TURN_MEASURE_CLASS = 'w-full chat-measure'

export const TURN_INDENT_CLASS = 'in-thread:ps-chat-gutter'

export const TURN_FRAME_CLASS = 'flex flex-col gap-1.5'

export const TURN_SPACED_FRAME_CLASS = `${TURN_FRAME_CLASS} in-thread:pt-chat-turn`

export const TURN_JOINED_FRAME_CLASS = `${TURN_FRAME_CLASS} in-thread:pt-trace-row`

export const USER_ROOT_CLASS = 'flex flex-col gap-1.5 min-w-0 self-stretch'

export const PROMPT_ROOT_CLASS = `relative flex items-start gap-0 min-w-0 self-stretch anim-msg ${TURN_MEASURE_CLASS}`

export const PROMPT_NOTES_ROW_CLASS = `${PROMPT_ROOT_CLASS} ${TURN_INDENT_CLASS}`

export const PROMPT_GUTTER_CLASS =
  'flex-none select-none w-chat-gutter text-chat-md leading-normal font-chat-mono text-chat-accent'

export const PROMPT_BODY_CLASS = 'flex flex-1 flex-col gap-2 min-w-0'

export const PROMPT_TEXT_CLASS =
  'min-w-0 whitespace-pre-wrap wrap-anywhere text-chat-md leading-normal font-chat-mono text-chat-prompt'

export const PROMPT_TIME_CLASS =
  'flex-none self-start text-end tabular-nums text-chat-micro leading-loose font-chat-mono text-chat-faint'

export const ASSISTANT_ROOT_CLASS = `flex flex-col gap-1.5 min-w-0 text-chat-text self-stretch relative anim-msg ${TURN_MEASURE_CLASS}`

export const ANSWER_ROW_CLASS = `flex min-w-0 w-full ${TURN_INDENT_CLASS}`

export const GROUP_ROW_CLASS = 'min-w-0'

export const GROUP_ROW_JOINED_CLASS = `${GROUP_ROW_CLASS} in-thread:ps-chat-trace-content`

export const ANSWER_ACTION_ROW_CLASS = `flex items-start h-6 min-w-0 ${TURN_INDENT_CLASS}`

export const ANSWER_CONTENT_CLASS = 'flex-1 min-w-0 text-chat-body leading-relaxed text-chat-text'

export const ANSWER_CONTENT_SETTLED_CLASS =
  'flex-1 min-w-0 text-chat-body leading-relaxed text-pretty text-chat-body-settled'
