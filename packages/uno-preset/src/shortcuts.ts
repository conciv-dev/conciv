import type {StaticShortcutMap} from 'unocss'

export const shortcuts = {
  'prose-chat':
    'prose-default !max-w-none !text-[0.875rem] !leading-[1.45] [overflow-wrap:anywhere] [&>:first-child]:mt-0 [&>:last-child]:mb-0',
  'scrollbar-hidden': 'scrollbar-none [&::-webkit-scrollbar]:hidden',
  'outline-focus': 'outline-2 outline-solid outline-primary-focus',
  'max-w-viewport-inset': 'max-w-[calc(100vw-2rem)]',
  'children-over-inline-styles':
    '*:!static *:!inset-auto *:!w-full *:!h-full *:!max-h-none *:!transform-none *:!opacity-100 *:!visible *:!pointer-events-auto *:!border-none *:!rounded-none *:!shadow-none',
} satisfies StaticShortcutMap

export const controls = {
  'margin-reset': 'm-0',
  'font-inherit-all': 'font-inherit text-size-inherit fw-inherit leading-inherit',
  'press-scale': 'active:not-disabled:[transform:scale(0.97)]',
  'trans-press':
    '[transition:background-color_120ms_var(--ease-out),border-color_120ms_var(--ease-out),color_120ms_var(--ease-out),opacity_120ms_var(--ease-out),transform_160ms_var(--ease-out)] motion-reduce:[transition-property:background-color,border-color,color,opacity]',
  'grid-icon-body': 'grid grid-cols-[auto_minmax(0,1fr)] [&>:not([data-part=icon])]:col-start-2',
  'shadow-tooltip': 'shadow-sm',
} satisfies StaticShortcutMap

export const effects = {
  'focus-ring': 'focus-visible:outline-focus focus-visible:outline-offset-2',
} satisfies StaticShortcutMap

export const shadows = {
  'shadow-chat': '[box-shadow:var(--chat-shadow)]',
  'shadow-chat-ring-accent': 'ring-1 ring-primary-edge',
  'shadow-chat-rule-left-accent': '[box-shadow:inset_2px_0_0_var(--chat-accent)]',
  'shadow-chat-hairline-top': '[box-shadow:inset_0_1px_0_var(--chat-border)]',
  'shadow-chat-pick': '[box-shadow:0_0_0_1px_var(--chat-accent),0_0_16px_var(--chat-accent-soft)]',
} satisfies StaticShortcutMap

export const layers = {
  'z-under': '-z-10',
  'z-raised': 'z-10',
  'z-nav': 'z-20',
  'z-floating': 'z-30',
  'z-toast': 'z-40',
  'z-modal': 'z-50',
  'z-drawer': 'z-60',
  'z-dropdown': 'z-70',
  'z-tooltip': 'z-80',
  'z-drag': 'z-90',
} satisfies StaticShortcutMap
