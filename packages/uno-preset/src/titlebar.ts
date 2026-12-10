import type {StaticShortcutMap} from 'unocss'

const FOLDED_HEIGHT = '30px'
const BUTTON = 'clamp(24px,6.5cqi,32px)'
const GAP = 'clamp(4px,1.6cqi,8px)'
const LIGHT = '14px'
const LIGHT_GAP = '8px'
const SIDE = `calc(${LIGHT}_+_${LIGHT_GAP}_+_${LIGHT}_+_${GAP}_+_${BUTTON})`
const REACH = `(var(--titlebar-height)_-_${FOLDED_HEIGHT})`
const EDGE = `calc(var(--titlebar-height)_-_var(--fold,0)_*_${REACH})`
const EDGE_WIDTH = 'clamp(0px,var(--fold,0)*100000px,1px)'
const FOLD_TRANSITION = 'var(--chat-duration-slow)_var(--chat-ease-expo)'
const BAR_ICON_LINE = 'clamp(14px,4cqi,16px)'

export const titlebar = {
  'titlebar-frame': '@container grid [--titlebar-height:clamp(44px,calc(10.57px_+_9.29cqi),57px)]',
  'titlebar-row': `[grid-area:1/1] z-1 self-start h-[var(--titlebar-height)] grid [--titlebar-side:${SIDE}] grid-cols-[var(--titlebar-side)_minmax(0,1fr)_var(--titlebar-side)] items-center px-[clamp(8px,2.6cqi,14px)] gap-x-[${GAP}] bg-base data-[folded]:cursor-pointer`,
  'titlebar-fold': `[clip-path:inset(0_0_calc(var(--fold,0)_*_${REACH})_0)] [background-image:linear-gradient(to_bottom,transparent_calc(${EDGE}_-_${EDGE_WIDTH}),var(--chat-border)_calc(${EDGE}_-_${EDGE_WIDTH}),var(--chat-border)_${EDGE},transparent_${EDGE})]`,
  'titlebar-bar': `justify-self-center w-full max-w-[680px] h-[clamp(30px,9cqi,40px)] text-[length:clamp(12px,3.6cqi,14px)] [translate:0_calc(var(--fold,0)_*_-1_*_${REACH}_/_2)]`,
  'titlebar-button': `size-[${BUTTON}] leading-[clamp(16px,4.4cqi,20px)]`,
  'titlebar-bar-icon': `leading-[${BAR_ICON_LINE}]`,
  'titlebar-status-slot': `w-[clamp(0px,calc((100cqi_-_400px)_*_1.15),46px)] overflow-clip leading-[${BAR_ICON_LINE}]`,
  'titlebar-dot': 'size-[clamp(22px,7cqi,28px)] [&>span]:size-[0.5lh]',
  'titlebar-content': `[grid-area:1/1] min-h-0 [mask-image:linear-gradient(to_bottom,transparent_${EDGE},#000_calc(${EDGE}_+_20px))]`,
  'titlebar-thread-inset': 'pt-[calc(var(--titlebar-height,0px)_+_12px)]',
  'titlebar-fold-motion': `[transition:clip-path_${FOLD_TRANSITION},translate_${FOLD_TRANSITION},opacity_${FOLD_TRANSITION}] motion-reduce:[transition:none]`,
} satisfies StaticShortcutMap
