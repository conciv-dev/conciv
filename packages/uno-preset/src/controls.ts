import type {StaticShortcutMap} from 'unocss'

export const controls = {
  'margin-reset': 'm-0',
  'font-inherit-all': 'font-inherit text-size-inherit fw-inherit leading-inherit',
  'press-scale': 'active:not-disabled:[transform:scale(0.97)]',
  'trans-press':
    '[transition:background-color_120ms_var(--chat-ease),border-color_120ms_var(--chat-ease),color_120ms_var(--chat-ease),opacity_120ms_var(--chat-ease),transform_160ms_var(--chat-ease)] motion-reduce:[transition-property:background-color,border-color,color,opacity]',
  'grid-icon-body': 'grid grid-cols-[auto_minmax(0,1fr)] [&>:not([data-part=icon])]:col-start-2',
  'trans-toast':
    '[transition:translate_400ms_var(--chat-ease),scale_400ms_var(--chat-ease),opacity_240ms_var(--chat-ease),height_400ms_var(--chat-ease)]',
  'underline-line': '[box-shadow:inset_0_-0.125rem_0_var(--chat-border-control)]',
  'underline-accent': '[box-shadow:inset_0_-0.125rem_0_var(--chat-accent)]',
  'shadow-tooltip': 'shadow-sm',
  'grid-cols-label-value': 'grid-cols-[auto_minmax(0,1fr)]',
  'grid-rows-label-value': 'grid-rows-[auto_auto]',
} satisfies StaticShortcutMap
