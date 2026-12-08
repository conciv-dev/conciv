import type {StaticShortcutMap} from 'unocss'

export const COLLAPSE_OPEN_DURATION = '200ms'

export const COLLAPSE_CLOSE_DURATION = '150ms'

export const motion = {
  'anim-dot1': 'animate-chat-dot animate-duration-[1.2s] animate-iteration-count-infinite motion-reduce:animate-none',
  'anim-dot2':
    'animate-chat-dot animate-duration-[1.2s] animate-delay-[0.15s] animate-iteration-count-infinite motion-reduce:animate-none',
  'anim-dot3':
    'animate-chat-dot animate-duration-[1.2s] animate-delay-[0.3s] animate-iteration-count-infinite motion-reduce:animate-none',
  'anim-msg': 'animate-chat-fade-in-up animate-duration-chat-normal animate-ease-chat motion-reduce:animate-none',
  'anim-msg-lg': 'animate-chat-fade-in-up animate-duration-[180ms] animate-ease-chat motion-reduce:animate-none',
  'anim-rise':
    'animate-chat-fade-in-up animate-duration-[320ms] animate-ease-chat-expo animate-fill-mode-backwards motion-reduce:animate-none',
  'anim-rise-d':
    'animate-chat-fade-in-up animate-duration-[320ms] animate-ease-chat-expo animate-delay-[40ms] animate-fill-mode-backwards motion-reduce:animate-none',
  'anim-show-delayed': 'animate-chat-show animate-duration-0 animate-delay-chat-show animate-fill-mode-both',
  'anim-switching': 'animate-pulse animate-duration-[1.2s] motion-reduce:animate-none',

  'anim-combo': 'animate-fade-in animate-duration-[120ms] animate-ease-chat motion-reduce:animate-none',
  'anim-popup-in':
    'origin-[var(--transform-origin)] animate-chat-presence-in animate-duration-[150ms] animate-ease-chat motion-reduce:animate-none',
  'anim-compact': 'animate-spin animate-duration-[0.85s] motion-reduce:animate-none',
  'anim-fab': 'animate-chat-zoom-in animate-duration-[360ms] animate-ease-chat-expo motion-reduce:animate-none',
  'anim-fab-ring':
    'animate-chat-fab-ring animate-duration-[1.6s] animate-ease-chat animate-iteration-count-infinite motion-reduce:animate-none',
  'anim-now': 'animate-fade-in animate-duration-[220ms] animate-ease-chat motion-reduce:animate-none',
  'anim-word-in': 'animate-chat-word-in animate-duration-[200ms] animate-ease-chat motion-reduce:animate-none',
  'anim-word-out': 'animate-chat-word-out animate-duration-[160ms] animate-ease-chat motion-reduce:animate-none',
  'anim-collapse-open': `animate-chat-collapse-open animate-duration-[${COLLAPSE_OPEN_DURATION}] animate-ease-chat motion-reduce:animate-duration-[0.01ms]`,
  'anim-collapse-closed': `animate-chat-collapse-close animate-duration-[${COLLAPSE_CLOSE_DURATION}] animate-ease-chat animate-fill-mode-forwards motion-reduce:animate-duration-[0.01ms]`,

  'anim-shake': 'animate-chat-shake animate-duration-chat-slow animate-ease-chat motion-reduce:animate-none',
  'anim-mark': 'animate-chat-mark-in animate-duration-chat-normal animate-ease-chat motion-reduce:animate-none',
  'anim-pop': 'animate-chat-fade-in-up animate-duration-[200ms] animate-ease-chat-expo motion-reduce:animate-none',
  'anim-presence-in':
    'animate-chat-presence-in animate-duration-[180ms] animate-ease-chat-expo motion-reduce:animate-none',
  'anim-presence-out':
    'animate-chat-presence-out animate-duration-[120ms] animate-ease-chat animate-fill-mode-both motion-reduce:animate-none',
  'anim-tab-right':
    'animate-chat-slide-in-right animate-duration-[200ms] animate-ease-chat-expo motion-reduce:animate-none',
  'anim-tab-left':
    'animate-chat-slide-in-left animate-duration-[200ms] animate-ease-chat-expo motion-reduce:animate-none',
  'anim-drawer-in-bottom':
    'animate-chat-drawer-in-bottom animate-duration-[500ms] animate-ease-chat-drawer motion-reduce:animate-none',
  'anim-drawer-out-bottom':
    'animate-chat-drawer-out-bottom animate-duration-[300ms] animate-ease-chat-in-out animate-fill-mode-forwards motion-reduce:animate-none',
  'anim-drawer-in-top':
    'animate-chat-drawer-in-top animate-duration-[500ms] animate-ease-chat-drawer motion-reduce:animate-none',
  'anim-drawer-out-top':
    'animate-chat-drawer-out-top animate-duration-[300ms] animate-ease-chat-in-out animate-fill-mode-forwards motion-reduce:animate-none',
  'anim-drawer-in-left':
    'animate-chat-drawer-in-left animate-duration-[500ms] animate-ease-chat-drawer motion-reduce:animate-none',
  'anim-drawer-out-left':
    'animate-chat-drawer-out-left animate-duration-[300ms] animate-ease-chat-in-out animate-fill-mode-forwards motion-reduce:animate-none',
  'anim-drawer-in-right':
    'animate-chat-drawer-in-right animate-duration-[500ms] animate-ease-chat-drawer motion-reduce:animate-none',
  'anim-drawer-out-right':
    'animate-chat-drawer-out-right animate-duration-[300ms] animate-ease-chat-in-out animate-fill-mode-forwards motion-reduce:animate-none',
  'anim-drawer-backdrop-in':
    'animate-fade-in animate-duration-[500ms] animate-ease-chat-drawer motion-reduce:animate-none',
  'anim-drawer-backdrop-out':
    'animate-fade-out animate-duration-[300ms] animate-ease-chat-in-out animate-fill-mode-forwards motion-reduce:animate-none',
  'anim-backdrop-in': 'animate-fade-in animate-duration-[180ms] animate-ease-chat motion-reduce:animate-none',
  'anim-backdrop-out':
    'animate-fade-out animate-duration-[120ms] animate-ease-chat animate-fill-mode-forwards motion-reduce:animate-none',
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
    '[--transition-duration:var(--chat-duration-normal)] [--transition-timing-function:var(--chat-ease-expo)] motion-reduce:[--transition-duration:0ms]',
  'indicator-motion-slow':
    '[--transition-duration:var(--chat-duration-slow)] [--transition-timing-function:var(--chat-ease-expo)] motion-reduce:[--transition-duration:0ms]',
  'trans-morph':
    '[transition:width_var(--chat-duration-normal)_var(--chat-ease),height_var(--chat-duration-normal)_var(--chat-ease),border-radius_var(--chat-duration-normal)_var(--chat-ease),rotate_var(--chat-duration-normal)_var(--chat-ease)] motion-reduce:[transition:none]',
  'trans-ruler':
    '[transition:width_var(--chat-duration-normal)_var(--chat-ease),height_var(--chat-duration-normal)_var(--chat-ease),background-color_var(--chat-duration-normal)_var(--chat-ease)] motion-reduce:[transition:none]',
  'trans-bg': '[transition:background-color_var(--chat-duration-fast)_var(--chat-ease)]',
  'trans-bg-tf': '[transition:background-color_120ms_var(--chat-ease),transform_100ms_var(--chat-ease)]',
  'trans-border': '[transition:border-color_120ms_var(--chat-ease)]',
  'trans-chip':
    '[transition:border-color_var(--chat-duration-fast)_var(--chat-ease),background-color_var(--chat-duration-fast)_var(--chat-ease)]',
  'trans-composer': '[transition:border-color_120ms_var(--chat-ease),box-shadow_120ms_var(--chat-ease)]',
  'trans-input':
    '[transition:border-color_120ms_var(--chat-ease),background-color_120ms_var(--chat-ease),transform_100ms_var(--chat-ease)]',
  'trans-color-bg':
    '[transition:color_var(--chat-duration-fast)_var(--chat-ease),background-color_var(--chat-duration-fast)_var(--chat-ease)]',
  'trans-cbb':
    '[transition:color_var(--chat-duration-fast)_var(--chat-ease),border-color_var(--chat-duration-fast)_var(--chat-ease),background-color_var(--chat-duration-fast)_var(--chat-ease)]',
  'trans-send': '[transition:transform_100ms_var(--chat-ease),background-color_120ms_var(--chat-ease)]',
  'trans-btn':
    '[transition:transform_100ms_var(--chat-ease),background-color_120ms_var(--chat-ease),border-color_120ms_var(--chat-ease),color_120ms_var(--chat-ease)]',
  'trans-lift': '[transition:transform_140ms_var(--chat-ease),box-shadow_140ms_var(--chat-ease)]',
  'trans-drawer': 'transition-transform duration-[500ms] ease-chat-drawer motion-reduce:transition-none',
  'trans-tf150': '[transition:transform_150ms_var(--chat-ease)]',
  'trans-tf160': '[transition:transform_160ms_var(--chat-ease)]',
  'trans-tf-op':
    '[transition:transform_var(--chat-duration-normal)_var(--chat-ease),opacity_var(--chat-duration-fast)_var(--chat-ease)]',
  'trans-op-rotate':
    '[transition:opacity_var(--chat-duration-fast)_var(--chat-ease),rotate_var(--chat-duration-fast)_var(--chat-ease)]',
  'trans-pop-in': '[transition:opacity_200ms_var(--chat-ease),transform_240ms_var(--chat-ease-expo),visibility_0s]',
  'trans-pop-out':
    '[transition:opacity_200ms_var(--chat-ease),transform_240ms_var(--chat-ease-expo),visibility_0s_linear_240ms]',
} satisfies StaticShortcutMap
