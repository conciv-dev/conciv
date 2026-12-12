import type {StaticShortcutMap} from 'unocss'

export const shortcuts = {
  'scrollbar-hidden': 'scrollbar-none [&::-webkit-scrollbar]:hidden',
  'outline-focus': 'outline-2 outline-solid outline-primary-focus',
  'focus-ring': 'focus-visible:outline-focus focus-visible:outline-offset-2',
  'focus-ring-inset': 'focus-visible:outline-focus focus-visible:-outline-offset-2',
  'cap-text': 'block text-cap-box',
  'max-w-viewport-inset': 'max-w-[calc(100vw-2rem)]',
  'font-inherit-all': 'font-inherit text-size-inherit fw-inherit leading-inherit',
  'dim-not-allowed': 'opacity-50 cursor-not-allowed',
  'press-scale': 'active:not-disabled:[transform:scale(0.97)]',
  'grid-icon-body': 'grid grid-cols-[auto_minmax(0,1fr)] [&>:not([data-part=icon])]:col-start-2',
} satisfies StaticShortcutMap
