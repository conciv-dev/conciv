export const SKELETON_PULSE = 'animate-pulse animate-duration-1200 motion-reduce:animate-none'

export const SKELETON = `[background-image:linear-gradient(90deg,var(--chat-fill)_25%,var(--chat-fill-strong)_50%,var(--chat-fill)_75%)] bg-[length:200%_100%] ${SKELETON_PULSE}`

export const MICRO_LABEL = 'font-mono text-xs leading-inherit uppercase tracking-widest color-faint'
export const ERROR_ROW = 'flex gap-2 items-center color-error text-xs'
export const ICON = 'size-4 block'
export const ACTION_ICON = 'size-5 block'
export const ICON_STROKE = 1.75

export const PANEL_ROOT = '[container-type:size] color-base font-sans text-sm leading-normal'
export const PANE_ACTION = 'text-xs leading-3.5 svg:icon-line rounded-lg'
export const REVEAL_MOTION = 'duration-240 ease-expo'

export const COUNT_BADGE =
  'inline-flex items-center justify-center rounded-pill text-xs leading-none font-semibold tabular-nums'

export const HIGHLIGHT_MARKS =
  '[&_mark]:bg-primary-soft [&_mark]:color-base [&_mark]:rounded-xs [&_mark]:[box-shadow:inset_0_-1px_var(--chat-accent)] [&_mark]:animate-mark-in [&_mark]:animate-duration-200 [&_mark]:animate-ease-out [&_mark]:motion-reduce:animate-none'
