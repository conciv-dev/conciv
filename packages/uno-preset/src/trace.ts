import type {StaticShortcutMap} from 'unocss'
import {COLLAPSE_CLOSE_DURATION, COLLAPSE_OPEN_DURATION} from './motion.js'

const HALF_GUTTER = 'calc(var(--chat-trace-gutter)/2)'

const ROW_GAP = 'var(--spacing)'

const BELOW_ROW_GAP = `bottom-[calc(-1*${ROW_GAP})]`

const JOIN_ABOVE =
  'before:content-empty before:absolute before:bottom-full before:start-chat-mark before:w-px before:bg-chat-glyph before:pointer-events-none'

const RAIL_LINE = 'before:w-px before:bg-chat-glyph before:pointer-events-none'

const RAIL_AT = 'var(--rail-at,50%)'

const HALF_STROKE = '0.5px'

const LIFT_TO_MIDDLE = `[translate:0_calc(-50%+${HALF_STROKE})]`

const HIDE_ABOVE_ROW = `[mask-image:linear-gradient(transparent_calc(50%-${HALF_STROKE}),#000_0)]`

const HIDPI_TICK = `hidpi:before:top-0 hidpi:before:h-[calc(2*${RAIL_AT})] hidpi:before:bg-transparent hidpi:before:border-solid hidpi:before:border-b hidpi:before:border-chat-glyph hidpi:before:${LIFT_TO_MIDDLE}`

const HIDPI_ELBOW = `hidpi:after:h-[calc(2*${RAIL_AT})] hidpi:after:${LIFT_TO_MIDDLE} hidpi:after:${HIDE_ABOVE_ROW}`

const RAIL_CARD = `relative [--rail-at:calc(var(--chat-trace-gutter)/2+var(--chat-text-md)*0.625*var(--optical-scale,1)+1px)] before:content-empty before:absolute before:start-[${HALF_GUTTER}] before:border-solid before:border-s before:border-chat-glyph before:pointer-events-none`

const RAIL_CARD_JOINED = `${RAIL_CARD} before:top-[calc(-1*var(--chat-turn-gap))]`

const RAIL_CARD_TICK = `after:content-empty after:absolute after:top-[calc(var(--rail-at)-${HALF_STROKE})] after:start-[calc(var(--chat-trace-gutter)/2+1px)] after:w-[calc(var(--chat-trace-content)-var(--chat-trace-gutter)/2-1px)] after:h-0 after:border-solid after:border-t after:border-chat-glyph after:pointer-events-none`

const RUN_TRAVEL =
  '[transition:translate_var(--rail-travel,var(--chat-duration-slow))_var(--chat-ease)] motion-reduce:transition-none'

const RUN_WINDOW = 'absolute start-0 w-[var(--chat-trace-gutter)] h-[var(--rail-height,0px)] overflow-hidden'

export const trace = {
  'rail-spine': `relative [--rail-tick:block] [--rail-elbow:none] before:content-empty before:absolute before:top-0 before:${BELOW_ROW_GAP} before:start-[${HALF_GUTTER}] ${RAIL_LINE}`,
  'rail-rows': `[&>li]:relative [&>li]:[--rail-tick:block] [&>li]:[--rail-elbow:none] [&>li]:before:content-empty [&>li]:before:absolute [&>li]:before:top-0 [&>li]:before:${BELOW_ROW_GAP} [&>li]:before:start-[${HALF_GUTTER}] [&>li]:before:w-px [&>li]:before:bg-chat-glyph [&>li]:before:pointer-events-none`,
  'rail-end':
    '[&>li:last-child]:before:hidden [&>li:last-child]:[--rail-tick:none] [&>li:last-child]:[--rail-elbow:block]',
  'rail-mark': `before:content-empty before:absolute before:top-[calc(${RAIL_AT}-${HALF_STROKE})] before:start-[calc(var(--chat-trace-gutter)/2+1px)] before:w-[calc(var(--chat-trace-gutter)/2-1px)] before:h-px before:bg-chat-glyph before:pointer-events-none before:[display:var(--rail-tick,none)] after:content-empty after:absolute after:top-0 after:start-[${HALF_GUTTER}] after:w-[${HALF_GUTTER}] after:h-[calc(${RAIL_AT}+${HALF_STROKE})] after:border-solid after:border-s after:border-b after:border-chat-glyph after:rounded-es-xs after:pointer-events-none after:[display:var(--rail-elbow,none)]`,
  'rail-mark-hidpi': `${HIDPI_TICK} ${HIDPI_ELBOW}`,
  'gap-trace-row': `[gap:${ROW_GAP}]`,
  'pt-trace-row': `[padding-top:${ROW_GAP}]`,
  'trace-fold': `flex flex-col [row-gap:0] [transition:row-gap_${COLLAPSE_CLOSE_DURATION}_var(--chat-ease)] data-open:[row-gap:${ROW_GAP}] data-open:[transition-duration:${COLLAPSE_OPEN_DURATION}] motion-reduce:transition-none`,
  'trace-glide':
    'absolute top-0 left-0 rounded-chat-sm bg-chat-accent-08 opacity-0 pointer-events-none [transition-property:opacity] [transition-duration:var(--chat-duration-normal)] ease-chat-expo motion-safe:[transition-property:translate,width,height,opacity]',
  'trace-glide-area': '[&_[data-rail-line]:hover]:bg-transparent',
  'rail-reset': '[--rail-tick:none] [--rail-elbow:none]',
  'rail-at-half-gutter': `[--rail-at:${HALF_GUTTER}]`,
  'rail-join-above': `${JOIN_ABOVE} before:h-chat-turn`,
  'rail-join-row': `${JOIN_ABOVE} before:h-[${ROW_GAP}]`,
  'rail-card-elbow': `${RAIL_CARD_JOINED} before:box-content before:w-[calc(var(--chat-trace-content)-var(--chat-trace-gutter)/2-1px)] before:h-[calc(var(--chat-turn-gap)+var(--rail-at)-${HALF_STROKE})] before:border-b before:rounded-es-xs`,
  'rail-card-tee': `${RAIL_CARD_JOINED} before:bottom-0 ${RAIL_CARD_TICK}`,
  'rail-card-head': `${RAIL_CARD} before:inset-y-0 ${RAIL_CARD_TICK}`,
  'rail-run-svg':
    'absolute top-0 start-0 w-[var(--chat-trace-gutter)] overflow-visible pointer-events-none rtl:-scale-x-100 origin-center',
  'rail-run-fade':
    'absolute top-0 start-0 w-[var(--chat-trace-gutter)] h-0 pointer-events-none [transition:opacity_var(--chat-duration-slow)_var(--chat-ease)] motion-reduce:transition-none',
  'rail-run-bottom': `${RUN_WINDOW} bottom-0 [translate:0_var(--rail-bottom,0px)] ${RUN_TRAVEL}`,
  'rail-run-top': `${RUN_WINDOW} top-full [translate:0_calc(var(--rail-top,0px)-var(--rail-bottom,0px))] ${RUN_TRAVEL}`,
  'rail-run-shift': `absolute top-0 start-0 [translate:0_calc(-1*var(--rail-top,0px))] ${RUN_TRAVEL}`,
  'min-w-trace-label': '[min-width:var(--chat-trace-label)]',
  'max-h-trace-clamp': '[max-height:var(--chat-trace-clamp)]',
  'max-h-trace-clamp-tall': '[max-height:var(--chat-trace-clamp-tall)]',
  'clamp-fade-up': '[background:linear-gradient(to_top,var(--clamp-fade-from,var(--chat-frame-bg)),transparent)]',
  'clamp-fade-down': '[background:linear-gradient(to_bottom,var(--clamp-fade-from,var(--chat-frame-bg)),transparent)]',
  'shadow-chat-accent-glow': '[box-shadow:0_0_4px_var(--chat-accent)]',
} satisfies StaticShortcutMap
