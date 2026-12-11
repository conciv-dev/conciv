import type {StaticShortcutMap} from 'unocss'

export const effects = {
  'focus-ring': 'focus-visible:outline-focus focus-visible:outline-offset-2',
  'focus-ring-always': 'focus:outline-focus focus:outline-offset-2',
  'focus-ring-inset-always': 'focus:outline-focus focus:-outline-offset-2',
  'ring-accent': 'ring-3 ring-primary-soft',
  'ring-inset-accent': 'ring-1 ring-inset ring-primary-edge',
} satisfies StaticShortcutMap
