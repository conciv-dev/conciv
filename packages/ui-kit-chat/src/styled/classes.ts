export const FOCUS_INSET = 'focus-visible:outline-focus focus-visible:-outline-offset-2'

export const REMOVE =
  'absolute -top-1 -end-1 size-4 rounded-full bg-transparent color-inverted transition-opacity motion-reduce:transition-none media-mouse:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-ring'

export const HIGHLIGHT = 'data-highlighted:bg-active data-highlighted:color-base'

export const SPIN = 'shrink-0 anim-tool-spin'

export const SHIMMER =
  '[background-image:linear-gradient(90deg,var(--chat-text-muted),var(--chat-text),var(--chat-text-muted))] bg-[length:200%_100%] bg-clip-text text-transparent animate-shimmer animate-duration-[1.6s] animate-ease-linear animate-iteration-count-infinite motion-reduce:animate-none motion-reduce:color-faint'

export const QUIET_TEXT_CLASS = 'text-xs leading-normal color-faint'

export const OUTCOME_TEXT = 'text-xs leading-chat-gutter whitespace-pre-wrap wrap-anywhere font-mono'

export const DANGER_TEXT_CLASS = `${OUTCOME_TEXT} color-error`
