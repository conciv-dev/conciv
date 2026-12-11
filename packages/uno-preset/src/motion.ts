import type {Theme} from '@unocss/preset-wind4'
import type {StaticShortcutMap} from 'unocss'

export const ease = {
  out: 'var(--chat-ease)',
  'in-out': 'var(--chat-ease-in-out)',
  expo: 'var(--chat-ease-expo)',
} satisfies Theme['ease']

export const COLLAPSE_OPEN_DURATION = '200ms'

export const COLLAPSE_CLOSE_DURATION = '150ms'

export const motion = {
  'anim-msg': 'animate-chat-fade-in-up animate-duration-200 animate-ease-out motion-reduce:animate-none',
  'anim-rise':
    'animate-chat-fade-in-up animate-duration-320 animate-ease-expo animate-fill-mode-backwards motion-reduce:animate-none',
  'anim-rise-d':
    'animate-chat-fade-in-up animate-duration-320 animate-ease-expo animate-delay-[40ms] animate-fill-mode-backwards motion-reduce:animate-none',
  'anim-show-delayed':
    'animate-chat-show animate-duration-0 animate-delay-[var(--chat-show-delay)] animate-fill-mode-both',
  'anim-switching': 'animate-pulse animate-duration-[1.2s] motion-reduce:animate-none',

  'anim-combo': 'animate-fade-in animate-duration-120 animate-ease-out motion-reduce:animate-none',
  'anim-compact': 'animate-spin animate-duration-[0.85s] motion-reduce:animate-none',
  'anim-fab': 'animate-chat-zoom-in animate-duration-360 animate-ease-expo motion-reduce:animate-none',
  'anim-fab-ring':
    'animate-chat-fab-ring animate-duration-[1.6s] animate-ease-out animate-iteration-count-infinite motion-reduce:animate-none',
  'anim-word-in': 'animate-chat-word-in animate-duration-200 animate-ease-out motion-reduce:animate-none',
  'anim-word-out': 'animate-chat-word-out animate-duration-160 animate-ease-out motion-reduce:animate-none',
  'anim-collapse-open': `animate-chat-collapse-open animate-duration-[${COLLAPSE_OPEN_DURATION}] animate-ease-out motion-reduce:animate-none`,
  'anim-collapse-closed': `animate-chat-collapse-close animate-duration-[${COLLAPSE_CLOSE_DURATION}] animate-ease-out animate-fill-mode-forwards motion-reduce:animate-none`,

  'anim-pop': 'animate-chat-fade-in-up animate-duration-200 animate-ease-expo motion-reduce:animate-none',
  'anim-presence-in': 'animate-chat-presence-in animate-duration-180 animate-ease-expo motion-reduce:animate-none',
  'anim-presence-out':
    'animate-chat-presence-out animate-duration-120 animate-ease-out animate-fill-mode-both motion-reduce:animate-none',
  'anim-tab-left': 'animate-chat-slide-in-left animate-duration-200 animate-ease-expo motion-reduce:animate-none',
  'anim-pulse': 'animate-pulse animate-duration-[1.4s] motion-reduce:animate-none',
  'anim-skel': 'animate-pulse animate-duration-[1.2s] motion-reduce:animate-none',
  'anim-tool-spin': 'animate-spin animate-duration-[0.7s] motion-reduce:animate-none',
  'anim-run-ring':
    'animate-chat-run-pulse animate-duration-[1.5s] animate-ease-in-out animate-iteration-count-infinite motion-reduce:animate-none',
  'anim-think-shimmer':
    'animate-chat-think-shimmer animate-duration-[1.6s] animate-ease-linear animate-iteration-count-infinite motion-reduce:animate-none',

  'toast-stacked':
    '[translate:var(--x)_var(--y)] [scale:var(--scale)] [z-index:var(--z-index)] [height:var(--height)] [opacity:var(--opacity)] data-[overlap]:[opacity:calc(var(--opacity)*clamp(0,3_-_var(--index),1))] [transition:translate_400ms_var(--chat-ease),scale_400ms_var(--chat-ease),opacity_240ms_var(--chat-ease),height_400ms_var(--chat-ease)] motion-reduce:[transition:opacity_240ms_var(--chat-ease)]',
  'transform-pop-from': '[transform:translateY(8px)_scale(0.98)]',
  'indicator-motion':
    '[--transition-duration:200ms] [--transition-timing-function:var(--chat-ease-expo)] motion-reduce:[--transition-duration:0ms]',
  'indicator-motion-slow':
    '[--transition-duration:300ms] [--transition-timing-function:var(--chat-ease-expo)] motion-reduce:[--transition-duration:0ms]',
  'trans-morph':
    '[transition:width_200ms_var(--chat-ease),height_200ms_var(--chat-ease),border-radius_200ms_var(--chat-ease),rotate_200ms_var(--chat-ease)] motion-reduce:[transition:none]',
  'trans-ruler':
    '[transition:width_200ms_var(--chat-ease),height_200ms_var(--chat-ease),background-color_200ms_var(--chat-ease)] motion-reduce:[transition:none]',
  'trans-bg': '[transition:background-color_120ms_var(--chat-ease)]',
  'trans-border': '[transition:border-color_120ms_var(--chat-ease)]',
  'trans-chip': '[transition:border-color_120ms_var(--chat-ease),background-color_120ms_var(--chat-ease)]',
  'trans-color-bg': '[transition:color_120ms_var(--chat-ease),background-color_120ms_var(--chat-ease)]',
  'trans-cbb':
    '[transition:color_120ms_var(--chat-ease),border-color_120ms_var(--chat-ease),background-color_120ms_var(--chat-ease)]',
  'trans-lift': '[transition:transform_140ms_var(--chat-ease),box-shadow_140ms_var(--chat-ease)]',
  'trans-tf-op': '[transition:transform_200ms_var(--chat-ease),opacity_120ms_var(--chat-ease)]',
  'trans-op-rotate': '[transition:opacity_120ms_var(--chat-ease),rotate_120ms_var(--chat-ease)]',
  'trans-pop-in': '[transition:opacity_200ms_var(--chat-ease),transform_240ms_var(--chat-ease-expo),visibility_0s]',
  'trans-pop-out':
    '[transition:opacity_200ms_var(--chat-ease),transform_240ms_var(--chat-ease-expo),visibility_0s_linear_240ms]',
} satisfies StaticShortcutMap
