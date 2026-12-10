import {toEscapedSelector, type Rule, type StaticShortcutMap} from 'unocss'

export const chat = {
  'gap-chat-turn': '[gap:var(--chat-turn-gap)]',
  'mask-fade-y': '[mask-image:linear-gradient(to_bottom,transparent,black_1.5rem,black_calc(100%-1.5rem),transparent)]',
  'mask-fade-right': '[mask-image:linear-gradient(to_right,black_calc(100%_-_1.25rem),transparent)]',
  'bg-shimmer-text':
    '[background-image:linear-gradient(90deg,var(--chat-text-muted),var(--chat-text),var(--chat-text-muted))] [background-size:200%_100%]',
  'word-spacing-tight': '[word-spacing:-0.3em]',
  'max-w-available': '[max-width:var(--available-width)]',
  'content-data-label': 'content-[attr(data-label)]',
} satisfies StaticShortcutMap

export const chatRules: Rule[] = [
  [
    /^code-surface-gap-2$/,
    (_match, {rawSelector}) =>
      `${toEscapedSelector(rawSelector)} > [data-code-surface] {\n  margin-block: calc(var(--spacing) * 2);\n}`,
  ],
]
