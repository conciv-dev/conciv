const RAIL_LINE = 'before:w-px before:[background-color:var(--chat-border-strong)] before:pointer-events-none'

const JOIN_ABOVE = `before:content-empty before:absolute before:bottom-full before:start-[var(--chat-mark)] ${RAIL_LINE}`

const RAIL_CARD =
  'relative [--rail-at:calc(var(--chat-trace-gutter)/2+var(--text-sm-fontSize)*0.625*var(--optical-scale,1)+1px)] before:content-empty before:absolute before:start-[calc(var(--chat-trace-gutter)/2)] before:border-solid before:border-s before:border-strong before:pointer-events-none'

const RAIL_CARD_JOINED = `${RAIL_CARD} before:top-[calc(-1*var(--chat-turn-gap))]`

const RAIL_CARD_TICK =
  'after:content-empty after:absolute after:top-[var(--rail-at)] after:start-[calc(var(--chat-trace-gutter)/2+1px)] after:w-[calc(var(--chat-trace-content)-var(--chat-trace-gutter)/2-1px)] after:h-px after:[background-color:var(--chat-border-strong)] after:pointer-events-none'

export const RAIL_SPINE = `relative [--rail-tick:block] [--rail-elbow:none] before:content-empty before:absolute before:top-0 before:bottom-[calc(-1*var(--spacing))] before:start-[calc(var(--chat-trace-gutter)/2)] ${RAIL_LINE}`

export const RAIL_ROWS =
  '[&>li]:relative [&>li]:[--rail-tick:block] [&>li]:[--rail-elbow:none] [&>li]:before:content-empty [&>li]:before:absolute [&>li]:before:top-0 [&>li]:before:bottom-[calc(-1*var(--spacing))] [&>li]:before:start-[calc(var(--chat-trace-gutter)/2)] [&>li]:before:w-px [&>li]:before:[background-color:var(--chat-border-strong)] [&>li]:before:pointer-events-none'

export const RAIL_END =
  '[&>li:last-child]:before:hidden [&>li:last-child]:[--rail-tick:none] [&>li:last-child]:[--rail-elbow:block]'

export const RAIL_MARK =
  'before:content-empty before:absolute before:top-[var(--rail-at,50%)] before:start-[calc(var(--chat-trace-gutter)/2+1px)] before:w-[calc(var(--chat-trace-gutter)/2-1px)] before:h-px before:[background-color:var(--chat-border-strong)] before:pointer-events-none before:[display:var(--rail-tick,none)] after:content-empty after:absolute after:top-0 after:start-[calc(var(--chat-trace-gutter)/2)] after:w-[calc(var(--chat-trace-gutter)/2)] after:h-[calc(var(--rail-at,50%)+1px)] after:border-solid after:border-s after:border-b after:border-strong after:rounded-es-xs after:pointer-events-none after:[display:var(--rail-elbow,none)]'

export const RAIL_RESET = '[--rail-tick:none] [--rail-elbow:none]'

export const RAIL_JOIN_ABOVE = `${JOIN_ABOVE} before:h-[var(--chat-turn-gap)]`

export const RAIL_JOIN_ROW = `${JOIN_ABOVE} before:h-[var(--spacing)]`

export const RAIL_CARD_ELBOW = `${RAIL_CARD_JOINED} before:w-[calc(var(--chat-trace-content)-var(--chat-trace-gutter)/2)] before:h-[calc(var(--chat-turn-gap)+var(--rail-at)+1px)] before:border-b before:rounded-es-xs`

export const RAIL_CARD_TEE = `${RAIL_CARD_JOINED} before:bottom-0 ${RAIL_CARD_TICK}`

export const RAIL_CARD_HEAD = `${RAIL_CARD} before:inset-y-0 ${RAIL_CARD_TICK}`

export const GLIDE_AREA = '[&_[data-rail-line]:hover]:bg-transparent'
