import type {Theme} from '@unocss/preset-wind4'
import {generateThemeVariable} from '@unocss/preset-wind4/utils'
import type {Preset, Rule, StaticShortcutMap} from 'unocss'

const DRAWER_REST = 'translate3d(var(--drawer-translate-x,0),var(--drawer-translate-y,0),0)'

const LOADER_SWEEPS = {
  a: {from: '0deg', to: '360deg'},
  b: {from: '0deg', to: '360deg'},
  c: {from: '180deg', to: '-180deg'},
  d: {from: '270deg', to: '630deg'},
}

const loaderKeyframes = Object.fromEntries(
  Object.entries(LOADER_SWEEPS).map(([arc, sweep]) => [
    `loader-sweep-${arc}`,
    `{to{--loader-angle-${arc}:${sweep.to}}}`,
  ]),
)

export const loaderAngles = Object.entries(LOADER_SWEEPS).map(([arc, sweep]) => ({
  name: `--loader-angle-${arc}`,
  syntax: '<angle>',
  inherits: false,
  initial: sweep.from,
}))

export const animation = {
  keyframes: {
    ripple: '{0%{opacity:0.7;transform:scale(1)}70%,100%{opacity:0;transform:scale(1.5)}}',
    show: '{from{visibility:hidden}to{visibility:visible}}',
    'run-pulse': '{0%,100%{opacity:1;transform:scale(1)}50%{opacity:0.35;transform:scale(0.6)}}',
    'collapse-open': '{from{grid-template-rows:0fr}to{grid-template-rows:1fr}}',
    'collapse-close': '{from{grid-template-rows:1fr}to{grid-template-rows:0fr}}',
    shimmer: '{to{background-position:-200% 0}}',
    'presence-in': '{from{opacity:0;transform:scale(0.96)}to{opacity:1;transform:scale(1)}}',
    'presence-out': '{from{opacity:1;transform:scale(1)}to{opacity:0;transform:scale(0.96)}}',
    'pane-slide-in': '{from{opacity:0;transform:translateX(-14px)}to{opacity:1;transform:translateX(0)}}',
    'word-in': '{from{opacity:0;transform:translateY(100%)}to{opacity:1;transform:translateY(0)}}',
    'word-out': '{from{opacity:1;transform:translateY(0)}to{opacity:0;transform:translateY(-100%)}}',
    'mark-in': '{from{background-color:transparent;box-shadow:none}}',
    rise: '{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}',
    'fab-in': '{from{opacity:0;transform:scale(0.9)}to{opacity:1;transform:scale(1)}}',
    'pin-input-shake':
      '{0%,100%{transform:translateX(0)}20%{transform:translateX(-6px)}40%{transform:translateX(5px)}60%{transform:translateX(-3px)}80%{transform:translateX(2px)}}',
    'drawer-in': `{from{transform:var(--drawer-away)}to{transform:${DRAWER_REST}}}`,
    'drawer-out': `{from{transform:${DRAWER_REST}}to{transform:var(--drawer-away)}}`,
    'loader-breathe': '{0%,100%{transform:scale(1)}50%{transform:scale(1.02)}}',
    ...loaderKeyframes,
  },
  durations: {'pin-input-shake': '300ms'},
  timingFns: {'pin-input-shake': 'var(--ease-out)'},
} satisfies Theme['animation']

export const motion = {
  'anim-rise':
    'animate-rise animate-duration-320 animate-ease-expo animate-fill-mode-backwards motion-reduce:animate-none',
  'anim-rise-quick': 'animate-rise animate-duration-200 animate-ease-out motion-reduce:animate-none',
  'anim-rise-snap': 'animate-rise animate-duration-200 animate-ease-expo motion-reduce:animate-none',
  'anim-show-delayed': 'animate-show animate-duration-0 animate-delay-[var(--chat-show-delay)] animate-fill-mode-both',
  'anim-fade-in': 'animate-fade-in animate-duration-120 animate-ease-out motion-reduce:animate-none',
  'anim-compact': 'animate-spin animate-duration-850 motion-reduce:animate-none',
  'anim-ripple':
    'animate-ripple animate-duration-1600 animate-ease-out animate-iteration-count-infinite motion-reduce:animate-none',
  'anim-collapse-open': 'animate-collapse-open animate-duration-200 animate-ease-out motion-reduce:animate-none',
  'anim-collapse-close':
    'animate-collapse-close animate-duration-150 animate-ease-out animate-fill-mode-forwards motion-reduce:animate-none',
  'anim-presence-in': 'animate-presence-in animate-duration-180 animate-ease-expo motion-reduce:animate-none',
  'anim-presence-out':
    'animate-presence-out animate-duration-120 animate-ease-out animate-fill-mode-both motion-reduce:animate-none',
  'anim-pulse': 'animate-pulse animate-duration-1400 motion-reduce:animate-none',
  'anim-tool-spin': 'animate-spin animate-duration-700 motion-reduce:animate-none',
  'anim-run-ring':
    'animate-run-pulse animate-duration-1500 animate-ease-in-out animate-iteration-count-infinite motion-reduce:animate-none',
  'trans-colors': 'transition-[color,background-color,border-color] duration-120 ease-out',
  'trans-op-rotate': 'transition-[opacity,rotate] duration-120 ease-out',
  'trans-inset-size': '[--transition-timing-function:var(--ease-expo)] motion-reduce:[--transition-duration:0ms]',
  'trans-translate-scale-op-height':
    'transition-[translate,scale,opacity,height] duration-[400ms,400ms,240ms,400ms] ease-out motion-reduce:transition-[opacity] motion-reduce:duration-240',
  'trans-colors-op-transform':
    'transition-[background-color,border-color,color,opacity,transform] duration-[120ms,120ms,120ms,120ms,160ms] ease-out motion-reduce:transition-[background-color,border-color,color,opacity]',
} satisfies StaticShortcutMap

export function animationEaseAfterWind4(ease: Theme['ease']): Preset {
  return {
    name: '@internal/uno-preset/animation-ease-after-wind4',
    rules: Object.keys(ease ?? {}).map((key): Rule => [
      `animate-ease-${key}`,
      {'animation-timing-function': generateThemeVariable('ease', key)},
    ]),
  }
}
