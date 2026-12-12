import type {StaticShortcutMap} from 'unocss'

const COLLAPSE_OPEN_DURATION = '200ms'

const COLLAPSE_CLOSE_DURATION = '150ms'

export const motion = {
  'anim-msg': 'animate-chat-fade-in-up animate-duration-200 animate-ease-out motion-reduce:animate-none',
  'anim-rise':
    'animate-chat-fade-in-up animate-duration-[320ms] animate-ease-expo animate-fill-mode-backwards motion-reduce:animate-none',
  'anim-show-delayed': 'animate-chat-show animate-duration-0 animate-delay-$chat-show-delay animate-fill-mode-both',

  'anim-combo': 'animate-fade-in animate-duration-[120ms] animate-ease-out motion-reduce:animate-none',
  'anim-compact': 'animate-spin animate-duration-[0.85s] motion-reduce:animate-none',
  'anim-fab-ring':
    'animate-chat-fab-ring animate-duration-[1.6s] animate-ease-out animate-iteration-count-infinite motion-reduce:animate-none',
  'anim-collapse-open': `animate-chat-collapse-open animate-duration-[${COLLAPSE_OPEN_DURATION}] animate-ease-out motion-reduce:animate-none`,
  'anim-collapse-closed': `animate-chat-collapse-close animate-duration-[${COLLAPSE_CLOSE_DURATION}] animate-ease-out animate-fill-mode-forwards motion-reduce:animate-none`,

  'anim-mark': 'animate-chat-mark-in animate-duration-200 animate-ease-out motion-reduce:animate-none',
  'anim-pop': 'animate-chat-fade-in-up animate-duration-[200ms] animate-ease-expo motion-reduce:animate-none',
  'anim-presence-in': 'animate-chat-presence-in animate-duration-[180ms] animate-ease-expo motion-reduce:animate-none',
  'anim-presence-out':
    'animate-chat-presence-out animate-duration-[120ms] animate-ease-out animate-fill-mode-both motion-reduce:animate-none',
  'anim-pulse': 'animate-pulse animate-duration-[1.4s] motion-reduce:animate-none',
  'anim-tool-spin': 'animate-spin animate-duration-[0.7s] motion-reduce:animate-none',
  'anim-run-ring':
    'animate-chat-run-pulse animate-duration-[1.5s] animate-ease-in-out animate-iteration-count-infinite motion-reduce:animate-none',

  'trans-bg': '[transition:background-color_120ms_var(--ease-out)]',
  'trans-border': '[transition:border-color_120ms_var(--ease-out)]',
  'trans-chip': '[transition:border-color_120ms_var(--ease-out),background-color_120ms_var(--ease-out)]',
  'trans-color-bg': '[transition:color_120ms_var(--ease-out),background-color_120ms_var(--ease-out)]',
  'trans-cbb':
    '[transition:color_120ms_var(--ease-out),border-color_120ms_var(--ease-out),background-color_120ms_var(--ease-out)]',
  'trans-op-rotate': '[transition:opacity_120ms_var(--ease-out),rotate_120ms_var(--ease-out)]',
} satisfies StaticShortcutMap
