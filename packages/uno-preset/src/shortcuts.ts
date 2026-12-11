import type {StaticShortcutMap} from 'unocss'

export const zLayers = {
  'z-whiteboard': 'z-[-30]',
  'z-panel-side-ruler': 'z-[-20]',
  'z-drawer-pass-through-fill': 'z-[-10]',
  'z-earlier-messages': 'z-[10]',
  'z-status-group': 'z-[20]',
  'z-quick-grabber': 'z-[30]',
  'z-code-actions': 'z-[40]',
  'z-panel-handles': 'z-[50]',
  'z-permission-strip': 'z-[60]',
  'z-status-count': 'z-[70]',
  'z-error-banner': 'z-[90]',
  'z-floating-panel': 'z-[110]',
  'z-toast': 'z-[120]',
  'z-toast-stack': 'z-[var(--z-index)]',
  'z-modal-backdrop': 'z-[140]',
  'z-modal-content': 'z-[150]',
  'z-drawer-backdrop': 'z-[160]',
  'z-drawer-content': 'z-[170]',
  'z-dropdown': 'z-[180]',
  'z-tooltip': 'z-[190]',
  'z-drag-preview': 'z-[200]',
  'z-edge-tab': 'z-[210]',
} satisfies StaticShortcutMap

export const shadows = {
  'shadow-sm': '[box-shadow:var(--chat-shadow-sm)]',
  'shadow-lg': '[box-shadow:var(--chat-shadow-lg)]',
} satisfies StaticShortcutMap

export const shortcuts = {
  'prose-chat': 'prose-default prose-sm break-anywhere [&>:first-child]:mt-0 [&>:last-child]:mb-0',
  'scrollbar-hidden': 'scrollbar-none [&::-webkit-scrollbar]:hidden',
  'outline-focus': 'outline-2 outline-solid outline-primary-focus',
  'focus-ring': 'focus-visible:outline-focus focus-visible:outline-offset-2',
  'max-w-viewport-inset': 'max-w-[calc(100vw-2rem)]',
  'progress-circle-md': '[--size:1.375rem] [--thickness:0.15625rem]',
  'font-inherit-all': 'font-inherit text-size-inherit fw-inherit leading-inherit',
  'press-scale': 'active:not-disabled:[transform:scale(0.97)]',
  'grid-icon-body': 'grid grid-cols-[auto_minmax(0,1fr)] [&>:not([data-part=icon])]:col-start-2',
} satisfies StaticShortcutMap
