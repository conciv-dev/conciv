import type {Theme} from '@unocss/preset-wind4'
import type {Preflight, StaticShortcutMap} from 'unocss'

export const ease = {
  out: 'var(--chat-ease)',
  'in-out': 'var(--chat-ease-in-out)',
  expo: 'var(--chat-ease-expo)',
} satisfies Theme['ease']

const DRAWER_REST = 'translate3d(var(--drawer-translate-x,0),var(--drawer-translate-y,0),0)'

const DRAWER_AWAY = {
  bottom: 'translate3d(0,100%,0)',
  top: 'translate3d(0,-100%,0)',
  left: 'translate3d(-100%,0,0)',
  right: 'translate3d(100%,0,0)',
}

const drawerKeyframes = Object.fromEntries(
  Object.entries(DRAWER_AWAY).flatMap(([side, away]) => [
    [`chat-drawer-in-${side}`, `{from{transform:${away}}to{transform:${DRAWER_REST}}}`],
    [`chat-drawer-out-${side}`, `{from{transform:${DRAWER_REST}}to{transform:${away}}}`],
  ]),
)

const LOADER_ANGLES = {a: '0deg', b: '0deg', c: '180deg', d: '270deg'}

export const animation = {
  keyframes: {
    'chat-fab-ring': '{0%{opacity:0.7;transform:scale(1)}70%,100%{opacity:0;transform:scale(1.5)}}',
    'chat-show': '{from{visibility:hidden}to{visibility:visible}}',
    'chat-run-pulse': '{0%,100%{opacity:1;transform:scale(1)}50%{opacity:0.35;transform:scale(0.6)}}',
    'chat-collapse-open': '{from{grid-template-rows:0fr}to{grid-template-rows:1fr}}',
    'chat-collapse-close': '{from{grid-template-rows:1fr}to{grid-template-rows:0fr}}',
    'chat-think-shimmer': '{to{background-position:-200% 0}}',
    'chat-presence-in': '{from{opacity:0;transform:scale(0.96)}to{opacity:1;transform:scale(1)}}',
    'chat-presence-out': '{from{opacity:1;transform:scale(1)}to{opacity:0;transform:scale(0.96)}}',
    'chat-slide-in-left': '{from{opacity:0;transform:translateX(-14px)}to{opacity:1;transform:translateX(0)}}',
    'chat-word-in': '{from{opacity:0;transform:translateY(100%)}to{opacity:1;transform:translateY(0)}}',
    'chat-word-out': '{from{opacity:1;transform:translateY(0)}to{opacity:0;transform:translateY(-100%)}}',
    'chat-mark-in': '{from{background-color:transparent;box-shadow:none}}',
    'chat-fade-in-up': '{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}',
    'chat-zoom-in': '{from{opacity:0;transform:scale(0.9)}to{opacity:1;transform:scale(1)}}',
    'chat-shake':
      '{0%,100%{transform:translateX(0)}20%{transform:translateX(-6px)}40%{transform:translateX(5px)}60%{transform:translateX(-3px)}80%{transform:translateX(2px)}}',
    ...drawerKeyframes,
    'loader-breathe': '{0%,100%{transform:scale(1)}50%{transform:scale(1.02)}}',
    'loader-sweep-a': '{to{--loader-angle-a:360deg}}',
    'loader-sweep-b': '{to{--loader-angle-b:360deg}}',
    'loader-sweep-c': '{to{--loader-angle-c:-180deg}}',
    'loader-sweep-d': '{to{--loader-angle-d:630deg}}',
  },
} satisfies Theme['animation']

export const loaderAnglePreflight: Preflight = {
  getCSS: () =>
    Object.entries(LOADER_ANGLES)
      .map(
        ([name, initial]) =>
          `@property --loader-angle-${name} {\n  syntax: '<angle>';\n  inherits: false;\n  initial-value: ${initial};\n}`,
      )
      .join('\n'),
}

export const motion = {
  'anim-msg': 'animate-chat-fade-in-up animate-duration-200 animate-ease-out motion-reduce:animate-none',
  'anim-rise':
    'animate-chat-fade-in-up animate-duration-320 animate-ease-expo animate-fill-mode-backwards motion-reduce:animate-none',
  'anim-show-delayed':
    'animate-chat-show animate-duration-0 animate-delay-[var(--chat-show-delay)] animate-fill-mode-both',
  'anim-combo': 'animate-fade-in animate-duration-120 animate-ease-out motion-reduce:animate-none',
  'anim-compact': 'animate-spin animate-duration-[0.85s] motion-reduce:animate-none',
  'anim-fab-ring':
    'animate-chat-fab-ring animate-duration-[1.6s] animate-ease-out animate-iteration-count-infinite motion-reduce:animate-none',
  'anim-collapse-open': 'animate-chat-collapse-open animate-duration-200 animate-ease-out motion-reduce:animate-none',
  'anim-collapse-closed':
    'animate-chat-collapse-close animate-duration-150 animate-ease-out animate-fill-mode-forwards motion-reduce:animate-none',
  'anim-pop': 'animate-chat-fade-in-up animate-duration-200 animate-ease-expo motion-reduce:animate-none',
  'anim-presence-in': 'animate-chat-presence-in animate-duration-180 animate-ease-expo motion-reduce:animate-none',
  'anim-presence-out':
    'animate-chat-presence-out animate-duration-120 animate-ease-out animate-fill-mode-both motion-reduce:animate-none',
  'anim-pulse': 'animate-pulse animate-duration-[1.4s] motion-reduce:animate-none',
  'anim-tool-spin': 'animate-spin animate-duration-[0.7s] motion-reduce:animate-none',
  'anim-run-ring':
    'animate-chat-run-pulse animate-duration-[1.5s] animate-ease-in-out animate-iteration-count-infinite motion-reduce:animate-none',
  'trans-bg': '[transition:background-color_120ms_var(--chat-ease)]',
  'trans-border': '[transition:border-color_120ms_var(--chat-ease)]',
  'trans-chip': '[transition:border-color_120ms_var(--chat-ease),background-color_120ms_var(--chat-ease)]',
  'trans-color-bg': '[transition:color_120ms_var(--chat-ease),background-color_120ms_var(--chat-ease)]',
  'trans-cbb':
    '[transition:color_120ms_var(--chat-ease),border-color_120ms_var(--chat-ease),background-color_120ms_var(--chat-ease)]',
  'trans-op-rotate': '[transition:opacity_120ms_var(--chat-ease),rotate_120ms_var(--chat-ease)]',
  'trans-press':
    '[transition:background-color_120ms_var(--chat-ease),border-color_120ms_var(--chat-ease),color_120ms_var(--chat-ease),opacity_120ms_var(--chat-ease),transform_160ms_var(--chat-ease)] motion-reduce:[transition-property:background-color,border-color,color,opacity]',
} satisfies StaticShortcutMap
