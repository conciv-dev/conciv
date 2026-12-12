import type {Theme} from '@unocss/preset-wind4'

export const animation = {
  keyframes: {
    'chat-fab-ring': '{0%{opacity:0.7;transform:scale(1)}70%,100%{opacity:0;transform:scale(1.5)}}',
    'chat-dot': '{0%,60%,100%{transform:translateY(0);opacity:0.4}30%{transform:translateY(-6px);opacity:1}}',
    'chat-show': '{from{visibility:hidden}to{visibility:visible}}',
    'chat-run-pulse': '{0%,100%{opacity:1;transform:scale(1)}50%{opacity:0.35;transform:scale(0.6)}}',

    'chat-collapse-open': '{from{grid-template-rows:0fr}to{grid-template-rows:1fr}}',
    'chat-collapse-close': '{from{grid-template-rows:1fr}to{grid-template-rows:0fr}}',

    'chat-think-shimmer': '{to{background-position:-200% 0}}',

    'chat-presence-in': '{from{opacity:0;transform:scale(0.96)}to{opacity:1;transform:scale(1)}}',
    'chat-presence-out': '{from{opacity:1;transform:scale(1)}to{opacity:0;transform:scale(0.96)}}',

    'chat-slide-in-right': '{from{opacity:0;transform:translateX(14px)}to{opacity:1;transform:translateX(0)}}',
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
    'chat-loader-breathe': '4s',
    'chat-loader-sweep-a': '3s',
    'chat-loader-sweep-b': '2.5s',
    'chat-loader-sweep-c': '4s',
    'chat-loader-sweep-d': '3.5s',
  },
  timingFns: {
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
} satisfies Theme['animation']
