import {toEscapedSelector, type Rule, type StaticShortcutMap} from 'unocss'

const FOLDED_HEIGHT = '30px'
const BUTTON = 'clamp(24px,6.5cqi,32px)'
const GAP = 'clamp(4px,1.6cqi,8px)'
const LIGHT = '14px'
const LIGHT_GAP = '8px'
const SIDE = `calc(${LIGHT}_+_${LIGHT_GAP}_+_${LIGHT}_+_${GAP}_+_${BUTTON})`
const REACH = `(var(--titlebar-height)_-_${FOLDED_HEIGHT})`
const EDGE = `calc(var(--titlebar-height)_-_var(--fold,0)_*_${REACH})`
const EDGE_WIDTH = 'clamp(0px,var(--fold,0)*100000px,1px)'
const FOLD_CLIP = `calc(var(--fold,0)_*_${REACH}_-_(1_-_min(1,var(--fold,0)_*_100000))_*_100vh)`
const BAR_ICON_LINE = 'clamp(14px,4cqi,16px)'
const STATUS_SLOT = '46px'
const STATUS_SLOT_END = `min(0px,calc((${STATUS_SLOT}_-_100%)_*_100000_-_100vw))`

export const titlebarRules: Rule[] = [
  [
    /^titlebar-frame$/,
    (_match, {rawSelector}) =>
      [
        `@property --fold {\n  syntax: '<number>';\n  inherits: true;\n  initial-value: 0;\n}`,
        `${toEscapedSelector(rawSelector)} {\n  container-type: inline-size;\n  display: grid;\n  --titlebar-height: clamp(44px, calc(10.57px + 9.29cqi), 57px);\n}`,
      ].join('\n'),
  ],
]

export const titlebar = {
  'titlebar-row': `[grid-area:1/1] z-1 self-start h-[var(--titlebar-height)] grid [--titlebar-side:${SIDE}] grid-cols-[var(--titlebar-side)_minmax(0,1fr)_var(--titlebar-side)] items-center px-[clamp(8px,2.6cqi,14px)] gap-x-[${GAP}] bg-base data-[folded]:cursor-pointer`,
  'titlebar-fold': `[clip-path:inset(-100vh_-100vw_${FOLD_CLIP}_-100vw)] [background-image:linear-gradient(to_bottom,transparent_calc(${EDGE}_-_${EDGE_WIDTH}),var(--chat-border)_calc(${EDGE}_-_${EDGE_WIDTH}),var(--chat-border)_${EDGE},transparent_${EDGE})]`,
  'titlebar-bar': `relative isolate justify-self-center w-full max-w-[680px] h-[clamp(30px,9cqi,40px)] text-[length:clamp(12px,3.6cqi,14px)] [translate:0_calc(var(--fold,0)_*_-1_*_${REACH}_/_2)] before:content-empty before:absolute before:inset-0 before:rounded-inherit before:-z-1 before:bg-hover before:opacity-[calc(1_-_var(--fold,0))]`,
  'titlebar-fade': '[opacity:max(0,calc(1_-_2_*_var(--fold,0)))]',
  'titlebar-line': '[&_*]:pointer-events-none',
  'titlebar-button': `size-[${BUTTON}] leading-[clamp(16px,4.4cqi,20px)]`,
  'titlebar-bar-icon': `leading-[${BAR_ICON_LINE}]`,
  'titlebar-status-slot': `w-[clamp(0px,calc((100cqi_-_400px)_*_1.15),${STATUS_SLOT})] [clip-path:inset(-100vh_${STATUS_SLOT_END}_-100vh_-100vw)] leading-[${BAR_ICON_LINE}]`,
  'titlebar-dot': 'size-[clamp(22px,7cqi,28px)] [&>span]:size-[0.5lh]',
  'titlebar-content': `[grid-area:1/1] min-h-0 pt-[var(--titlebar-height)] data-[overlay]:pt-0 [&[data-overlay]_[data-thread-viewport]]:pt-[calc(var(--titlebar-height)_+_12px)] data-[overlay]:[mask-image:linear-gradient(to_bottom,transparent_${EDGE},#000_calc(${EDGE}_+_20px))]`,
  'titlebar-fold-motion': [
    {transition: '--fold var(--chat-duration-slow) var(--chat-ease-expo)'},
    'motion-reduce:[transition:none]',
  ],
} satisfies StaticShortcutMap
