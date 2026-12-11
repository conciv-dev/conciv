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
  'z-modal-content': 'z-[2147483647]',
  'z-drawer-content': 'z-[2147483647]',
  'z-dropdown': 'z-[2147483647]',
  'z-tooltip': 'z-[2147483647]',
  'z-nav': 'z-[2147483647]',
  'z-floating-panel': 'z-[999999]',
  'z-playground-host': 'z-[2147483000]',
} satisfies StaticShortcutMap

export const shortcuts = {
  'prose-chat': 'prose-default prose-sm [overflow-wrap:anywhere] [&>:first-child]:mt-0 [&>:last-child]:mb-0',
  'pad-safe':
    'pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]',
  'details-marker-hidden': 'list-none [&::-webkit-details-marker]:hidden',
  'scrollbar-hidden': 'scrollbar-none [&::-webkit-scrollbar]:hidden',
  'outline-focus': 'outline-2 outline-solid outline-primary-focus',
  'max-w-viewport-inset': 'max-w-[calc(100vw-2rem)]',
  'content-middot': 'content-["·"]',
  'progress-circle-sm': '[--size:0.75rem] [--thickness:0.125rem]',
  'progress-circle-md': '[--size:1.375rem] [--thickness:0.15625rem]',
  'respect-hidden': '[&[hidden]]:hidden',
  'inherit-font': '[font:inherit]',
  'container-size': '[container-type:size]',
  'hide-separators': '[&_[role=separator]]:hidden',
  'mask-perforation-x':
    '[mask-image:repeating-linear-gradient(90deg,black_0_1px,transparent_1px_60px),repeating-linear-gradient(90deg,black_0_1px,transparent_1px_12px)] [mask-size:100%_100%,100%_50%] [mask-repeat:no-repeat] [mask-position:0_0] [&[data-axis=s]]:[mask-position:0_0,0_100%]',
  'mask-perforation-y':
    '[mask-image:repeating-linear-gradient(180deg,black_0_1px,transparent_1px_60px),repeating-linear-gradient(180deg,black_0_1px,transparent_1px_12px)] [mask-size:100%_100%,50%_100%] [mask-repeat:no-repeat] [mask-position:0_0] [&[data-axis=e]]:[mask-position:0_0,100%_0]',
  'mask-fade-bottom': '[mask-image:linear-gradient(to_bottom,black_2.5rem,transparent_3rem)]',
  'highlight-marks':
    '[&_mark]:bg-primary-soft [&_mark]:color-base [&_mark]:rounded-xs [&_mark]:[box-shadow:inset_0_-1px_var(--chat-accent)] [&_mark]:anim-mark',
  'mask-scroll-fade-x':
    '[--fade-start:0rem] [--fade-end:0rem] [&[data-overflow-x]:not([data-at-left])]:[--fade-start:1.5rem] [&[data-overflow-x]:not([data-at-right])]:[--fade-end:1.5rem] [&[data-overflow-x]]:[mask-image:linear-gradient(to_right,transparent,black_var(--fade-start),black_calc(100%_-_var(--fade-end)),transparent)]',
} satisfies StaticShortcutMap
