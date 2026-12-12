import type {StaticShortcutMap} from 'unocss'

export const shortcuts = {
  'prose-chat':
    'prose-default !max-w-none !text-[0.875rem] !leading-[1.45] [overflow-wrap:anywhere] [&>:first-child]:mt-0 [&>:last-child]:mb-0',
  'scrollbar-hidden': 'scrollbar-none [&::-webkit-scrollbar]:hidden',
  'outline-focus': 'outline-2 outline-solid outline-primary-focus',
  'max-w-viewport-inset': 'max-w-[calc(100vw-2rem)]',
} satisfies StaticShortcutMap
