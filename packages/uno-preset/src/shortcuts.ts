import type {StaticShortcutMap} from 'unocss'

export const zLayers = {
  'z-panel-side-ruler': 'z-[-1]',
  'z-drawer-pass-through-fill': 'z-[-1]',
  'z-whiteboard': 'z-[-1]',
  'z-earlier-messages': 'z-[1]',
  'z-status-group': 'z-[1]',
  'z-quick-grabber': 'z-[2]',
  'z-code-actions': 'z-[2]',
  'z-panel-handles': 'z-[3]',
  'z-permission-strip': 'z-[10]',
  'z-status-count': 'z-[10]',
  'z-drag-preview': 'z-[2147483646]',
  'z-error-banner': 'z-[2147483646]',
  'z-modal-backdrop': 'z-[2147483646]',
  'z-drawer-backdrop': 'z-[2147483646]',
  'z-toast': 'z-[2147483646]',
  'z-toast-stack': 'z-[var(--z-index)]',
  'z-modal-content': 'z-[2147483647]',
  'z-drawer-content': 'z-[2147483647]',
  'z-dropdown': 'z-[2147483647]',
  'z-tooltip': 'z-[2147483647]',
  'z-nav': 'z-[2147483647]',
  'z-floating-panel': 'z-[999999]',
  'z-playground-host': 'z-[2147483000]',
} satisfies StaticShortcutMap

export const shadows = {
  'shadow-sm': '[box-shadow:var(--chat-shadow-sm)]',
  'shadow-lg': '[box-shadow:var(--chat-shadow-lg)]',
} satisfies StaticShortcutMap

export const shortcuts = {
  'prose-chat': 'prose-default prose-sm [overflow-wrap:anywhere] [&>:first-child]:mt-0 [&>:last-child]:mb-0',
  'scrollbar-hidden': 'scrollbar-none [&::-webkit-scrollbar]:hidden',
  'outline-focus': 'outline-2 outline-solid outline-primary-focus',
  'focus-ring': 'focus-visible:outline-focus focus-visible:outline-offset-2',
  'max-w-viewport-inset': 'max-w-[calc(100vw-2rem)]',
  'progress-circle-md': '[--size:1.375rem] [--thickness:0.15625rem]',
  'margin-reset': 'm-0',
  'font-inherit-all': 'font-inherit text-size-inherit fw-inherit leading-inherit',
  'press-scale': 'active:not-disabled:[transform:scale(0.97)]',
  'grid-icon-body': 'grid grid-cols-[auto_minmax(0,1fr)] [&>:not([data-part=icon])]:col-start-2',
  'shadow-tooltip': 'shadow-sm',
} satisfies StaticShortcutMap
