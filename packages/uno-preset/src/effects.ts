import type {StaticShortcutMap} from 'unocss'

export const effects = {
  'focus-ring': 'focus-visible:outline-focus focus-visible:outline-offset-2',
  'focus-ring-always': 'focus:outline-focus focus:outline-offset-2',
  'focus-ring-inset-always': 'focus:outline-focus focus:-outline-offset-2',
  'ring-accent': 'ring-3 ring-primary-soft',
  'ring-inset-accent': 'ring-1 ring-inset ring-primary-edge',
  'skel-bg':
    '[background-image:linear-gradient(90deg,var(--chat-fill)_25%,var(--chat-fill-strong)_50%,var(--chat-fill)_75%)] [background-size:200%_100%]',
  'accent-sweep': 'bg-[linear-gradient(90deg,transparent,var(--chat-accent),transparent)]',
} satisfies StaticShortcutMap
