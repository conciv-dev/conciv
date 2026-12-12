import type {StaticShortcutMap} from 'unocss'

export const controls = {
  'margin-reset': 'm-0',
  'font-inherit-all': 'font-inherit text-size-inherit fw-inherit leading-inherit',
  'press-scale': 'active:not-disabled:[transform:scale(0.97)]',
  'trans-press':
    '[transition:background-color_120ms_var(--ease-out),border-color_120ms_var(--ease-out),color_120ms_var(--ease-out),opacity_120ms_var(--ease-out),transform_160ms_var(--ease-out)] motion-reduce:[transition-property:background-color,border-color,color,opacity]',
  'grid-icon-body': 'grid grid-cols-[auto_minmax(0,1fr)] [&>:not([data-part=icon])]:col-start-2',
  'trans-op': '[transition:opacity_150ms_var(--ease-out)]',
  'shadow-tooltip': 'shadow-sm',
  'max-w-viewport': 'max-w-[calc(100vw-2rem)]',
} satisfies StaticShortcutMap
