import type {StaticShortcutMap} from 'unocss'

export const shadows = {
  'shadow-sm': '[box-shadow:var(--chat-shadow-sm)]',
  'shadow-lg': '[box-shadow:var(--chat-shadow-lg)]',
  'shadow-chat': '[box-shadow:var(--chat-shadow)]',
  'shadow-chat-sm': '[box-shadow:var(--chat-shadow-sm)]',
  'shadow-chat-lg': '[box-shadow:var(--chat-shadow-lg)]',
  'shadow-chat-hover': '[box-shadow:var(--chat-shadow-hover)]',
  'shadow-chat-ring-accent': '[box-shadow:0_0_0_1px_var(--chat-accent)]',
  'shadow-chat-rule-left-accent': '[box-shadow:inset_2px_0_0_var(--chat-accent)]',
  'shadow-chat-hairline-top': '[box-shadow:inset_0_1px_0_var(--chat-line-soft)]',
  'shadow-chat-pick': '[box-shadow:0_0_0_1px_var(--chat-accent-line),0_0_16px_var(--chat-accent-20)]',
} satisfies StaticShortcutMap
