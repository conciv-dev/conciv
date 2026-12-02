export const TURN_MEASURE_CLASS = 'w-full [max-width:max(68ch,86cqi)]'

export const TURN_INDENT_CLASS = 'ps-[var(--chat-trace-gutter)]'

export const TURN_FRAME_CLASS = 'flex flex-col gap-1.5'

export const TURN_LEAD_CLASS = 'pt-1.5'

export const USER_ROOT_CLASS = 'flex flex-col gap-1.5 min-w-0 self-stretch'

export const PROMPT_ROOT_CLASS = `relative flex items-start gap-0 min-w-0 self-stretch anim-msg ${TURN_MEASURE_CLASS}`

export const PROMPT_NOTES_ROW_CLASS = `${PROMPT_ROOT_CLASS} ${TURN_INDENT_CLASS}`

export const PROMPT_GUTTER_CLASS =
  'flex-none select-none w-[var(--chat-trace-gutter)] text-chat-md leading-normal [font-family:var(--chat-mono)] text-chat-accent'

export const PROMPT_BODY_CLASS = 'flex flex-1 flex-col gap-2 min-w-0'

export const PROMPT_TEXT_CLASS =
  'min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere] text-chat-md leading-normal [font-family:var(--chat-mono)] text-chat-prompt'

export const PROMPT_TIME_CLASS =
  'flex-none self-start text-end tabular-nums text-chat-micro leading-loose [font-family:var(--chat-mono)] text-chat-faint'

export const ASSISTANT_ROOT_CLASS = `flex flex-col gap-1.5 min-w-0 [color:var(--chat-text)] self-stretch relative anim-msg ${TURN_MEASURE_CLASS}`

export const ANSWER_ROW_CLASS = `flex min-w-0 w-full ${TURN_INDENT_CLASS}`

export const ANSWER_ACTION_ROW_CLASS = `flex items-start h-6 min-w-0 ${TURN_INDENT_CLASS}`

export const ANSWER_CONTENT_CLASS = 'flex-1 min-w-0 text-chat-body leading-relaxed text-chat-text'

export const ANSWER_CONTENT_SETTLED_CLASS =
  'flex-1 min-w-0 text-chat-body leading-relaxed [text-wrap:pretty] text-chat-body-settled'

export const TARGET_CLASS =
  'aria-[current=location]:rounded-chat-sm aria-[current=location]:bg-chat-fill aria-[current=location]:ring-1 aria-[current=location]:ring-chat-line aria-[current=location]:ring-inset'
