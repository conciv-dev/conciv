import type {Theme} from '@unocss/preset-wind4'

export const ease = {
  chat: 'var(--chat-ease)',
  'chat-expo': 'var(--chat-ease-expo)',
  'chat-in-out': 'var(--chat-ease-in-out)',
  'chat-drawer': 'cubic-bezier(0.32, 0.72, 0, 1)',
} satisfies Theme['ease']
