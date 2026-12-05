import type {Theme} from '@unocss/preset-wind4'

export const duration = {
  'chat-fast': 'var(--chat-duration-fast)',
  'chat-normal': 'var(--chat-duration-normal)',
  'chat-slow': 'var(--chat-duration-slow)',
  'chat-pending': 'var(--chat-pending-delay)',
} satisfies Theme['duration']
