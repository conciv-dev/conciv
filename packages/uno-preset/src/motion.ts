import type {Theme} from '@unocss/preset-wind4'
import type {StaticShortcutMap} from 'unocss'
import {controls} from './shortcuts.js'

const SCALE_IN = '{from{opacity:0;transform:scale(0.96)}to{opacity:1;transform:scale(1)}}'
const FADE_IN = '{from{opacity:0}to{opacity:1}}'
const FADE_OUT = '{from{opacity:1}to{opacity:0}}'
const DRAWER_EASE = 'cubic-bezier(0.32,0.72,0,1)'
const DRAWER_IN = '500ms'
const DRAWER_OUT = '300ms'
const HOLD_END = {'animation-fill-mode': 'forwards'}

export const animation = {
  keyframes: {
    'chat-fab-ring': '{0%{opacity:0.7;transform:scale(1)}70%,100%{opacity:0;transform:scale(1.5)}}',
    'chat-show': '{from{visibility:hidden}to{visibility:visible}}',
    'chat-run-pulse': '{0%,100%{opacity:1;transform:scale(1)}50%{opacity:0.35;transform:scale(0.6)}}',

    'chat-collapse-open': '{from{grid-template-rows:0fr}to{grid-template-rows:1fr}}',
    'chat-collapse-close': '{from{grid-template-rows:1fr}to{grid-template-rows:0fr}}',

    'chat-think-shimmer': '{to{background-position:-200% 0}}',

    'chat-presence-in': SCALE_IN,
    'chat-popup-in': SCALE_IN,
    'chat-backdrop-in': FADE_IN,
    'chat-backdrop-out': FADE_OUT,
    'chat-drawer-backdrop-in': FADE_IN,
    'chat-drawer-backdrop-out': FADE_OUT,
    'chat-presence-out': '{from{opacity:1;transform:scale(1)}to{opacity:0;transform:scale(0.96)}}',

    'chat-slide-in-left': '{from{opacity:0;transform:translateX(-14px)}to{opacity:1;transform:translateX(0)}}',

    'chat-word-in': '{from{opacity:0;transform:translateY(100%)}to{opacity:1;transform:translateY(0)}}',
    'chat-word-out': '{from{opacity:1;transform:translateY(0)}to{opacity:0;transform:translateY(-100%)}}',

    'chat-fade-in-up': '{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}',
    'chat-mark-in': '{from{background-color:transparent;box-shadow:none}}',
    'chat-zoom-in': '{from{opacity:0;transform:scale(0.9)}to{opacity:1;transform:scale(1)}}',
    'chat-shake':
      '{0%,100%{transform:translateX(0)}20%{transform:translateX(-6px)}40%{transform:translateX(5px)}60%{transform:translateX(-3px)}80%{transform:translateX(2px)}}',

    'chat-loader-breathe': '{0%,100%{transform:scale(1)}50%{transform:scale(1.02)}}',
    'chat-loader-sweep-a': '{to{--loader-angle-a:360deg}}',
    'chat-loader-sweep-b': '{to{--loader-angle-b:360deg}}',
    'chat-loader-sweep-c': '{to{--loader-angle-c:-180deg}}',
    'chat-loader-sweep-d': '{to{--loader-angle-d:630deg}}',

    'chat-drawer-in-bottom':
      '{from{transform:translate3d(0,100%,0)}to{transform:translate3d(var(--drawer-translate-x,0),var(--drawer-translate-y,0),0)}}',
    'chat-drawer-out-bottom':
      '{from{transform:translate3d(var(--drawer-translate-x,0),var(--drawer-translate-y,0),0)}to{transform:translate3d(0,100%,0)}}',
    'chat-drawer-in-top':
      '{from{transform:translate3d(0,-100%,0)}to{transform:translate3d(var(--drawer-translate-x,0),var(--drawer-translate-y,0),0)}}',
    'chat-drawer-out-top':
      '{from{transform:translate3d(var(--drawer-translate-x,0),var(--drawer-translate-y,0),0)}to{transform:translate3d(0,-100%,0)}}',
    'chat-drawer-in-left':
      '{from{transform:translate3d(-100%,0,0)}to{transform:translate3d(var(--drawer-translate-x,0),var(--drawer-translate-y,0),0)}}',
    'chat-drawer-out-left':
      '{from{transform:translate3d(var(--drawer-translate-x,0),var(--drawer-translate-y,0),0)}to{transform:translate3d(-100%,0,0)}}',
    'chat-drawer-in-right':
      '{from{transform:translate3d(100%,0,0)}to{transform:translate3d(var(--drawer-translate-x,0),var(--drawer-translate-y,0),0)}}',
    'chat-drawer-out-right':
      '{from{transform:translate3d(var(--drawer-translate-x,0),var(--drawer-translate-y,0),0)}to{transform:translate3d(100%,0,0)}}',
  },
  durations: {
    'chat-popup-in': '150ms',
    'chat-mark-in': '200ms',
    'chat-backdrop-in': '180ms',
    'chat-backdrop-out': '120ms',
    'chat-word-in': '200ms',
    'chat-word-out': '160ms',
    'chat-shake': '300ms',
    'chat-drawer-backdrop-in': DRAWER_IN,
    'chat-drawer-backdrop-out': DRAWER_OUT,
    'chat-drawer-in-bottom': DRAWER_IN,
    'chat-drawer-in-top': DRAWER_IN,
    'chat-drawer-in-left': DRAWER_IN,
    'chat-drawer-in-right': DRAWER_IN,
    'chat-drawer-out-bottom': DRAWER_OUT,
    'chat-drawer-out-top': DRAWER_OUT,
    'chat-drawer-out-left': DRAWER_OUT,
    'chat-drawer-out-right': DRAWER_OUT,
    'chat-loader-breathe': '4s',
    'chat-loader-sweep-a': '3s',
    'chat-loader-sweep-b': '2.5s',
    'chat-loader-sweep-c': '4s',
    'chat-loader-sweep-d': '3.5s',
  },
  timingFns: {
    'chat-popup-in': 'var(--ease-out)',
    'chat-mark-in': 'var(--ease-out)',
    'chat-backdrop-in': 'var(--ease-out)',
    'chat-backdrop-out': 'var(--ease-out)',
    'chat-word-in': 'var(--ease-out)',
    'chat-word-out': 'var(--ease-out)',
    'chat-shake': 'var(--ease-out)',
    'chat-drawer-backdrop-in': DRAWER_EASE,
    'chat-drawer-backdrop-out': 'var(--ease-in-out)',
    'chat-drawer-in-bottom': DRAWER_EASE,
    'chat-drawer-in-top': DRAWER_EASE,
    'chat-drawer-in-left': DRAWER_EASE,
    'chat-drawer-in-right': DRAWER_EASE,
    'chat-drawer-out-bottom': 'var(--ease-in-out)',
    'chat-drawer-out-top': 'var(--ease-in-out)',
    'chat-drawer-out-left': 'var(--ease-in-out)',
    'chat-drawer-out-right': 'var(--ease-in-out)',
    'chat-loader-breathe': 'cubic-bezier(0.4,0,0.6,1)',
    'chat-loader-sweep-b': 'cubic-bezier(0.4,0,0.6,1)',
    'chat-loader-sweep-c': 'cubic-bezier(0.4,0,0.6,1)',
  },
  counts: {
    'chat-loader-breathe': 'infinite',
    'chat-loader-sweep-a': 'infinite',
    'chat-loader-sweep-b': 'infinite',
    'chat-loader-sweep-c': 'infinite',
    'chat-loader-sweep-d': 'infinite',
  },
  properties: {
    'chat-backdrop-out': HOLD_END,
    'chat-drawer-backdrop-out': HOLD_END,
    'chat-drawer-out-bottom': HOLD_END,
    'chat-drawer-out-top': HOLD_END,
    'chat-drawer-out-left': HOLD_END,
    'chat-drawer-out-right': HOLD_END,
  },
} satisfies Theme['animation']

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

export const transitionShortcuts = Object.keys({...controls, ...motion}).filter((name) => name.startsWith('trans-'))
