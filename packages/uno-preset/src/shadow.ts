import type {StaticShortcutMap} from 'unocss'

export const shadows = {
  'shadow-chat': '[box-shadow:var(--chat-shadow)]',
  'shadow-chat-ring-accent': 'ring-1 ring-primary-edge',
  'shadow-chat-rule-left-accent': '[box-shadow:inset_2px_0_0_var(--chat-accent)]',
  'shadow-chat-hairline-top': '[box-shadow:inset_0_1px_0_var(--chat-border)]',
  'shadow-chat-pick': '[box-shadow:0_0_0_1px_var(--chat-accent),0_0_16px_var(--chat-accent-soft)]',
} satisfies StaticShortcutMap
