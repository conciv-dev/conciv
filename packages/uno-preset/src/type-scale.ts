import type {Theme} from '@unocss/preset-wind4'
import {leading} from '@unocss/preset-wind4/theme'

export const text = {
  'chat-micro': {fontSize: 'var(--chat-text-micro)', lineHeight: leading.none},
  'chat-2xs': {fontSize: '0.65625rem', lineHeight: leading.none},
  'chat-xs': {fontSize: 'var(--chat-text-xs)', lineHeight: leading.snug},
  'chat-sm': {fontSize: 'var(--chat-text-sm)', lineHeight: leading.normal},
  'chat-base': {fontSize: '0.78125rem', lineHeight: leading.normal},
  'chat-md': {fontSize: 'var(--chat-text-md)', lineHeight: leading.normal},
  'chat-body': {fontSize: 'var(--chat-text-body)', lineHeight: leading.relaxed},
  'chat-lg': {fontSize: 'var(--chat-text-lg)', lineHeight: leading.normal},
  'chat-xl': {fontSize: '1.375rem', lineHeight: leading.tight},
} satisfies Theme['text']

export const lineHeight = {
  chat: '1.45',
  'chat-tight': '1.2',
  'chat-gutter': 'var(--chat-trace-gutter)',
} satisfies Theme['leading']

export const letterSpacing = {
  'chat-caps': '0.13em',
  'chat-tight': '-0.012em',
} satisfies Theme['tracking']
