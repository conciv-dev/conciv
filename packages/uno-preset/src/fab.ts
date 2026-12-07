import type {StaticShortcutMap} from 'unocss'

export const fab = {
  'fab-lift': 'pointer-fine:hover:[transform:translateY(-0.125rem)] pointer-fine:hover:shadow-chat-hover',
  'fab-lock-motion':
    '[transition:transform_240ms_var(--chat-ease-expo)_120ms] pointer-fine:group-hover:[transition:transform_240ms_var(--chat-ease-expo)] group-focus-visible:[transition:transform_240ms_var(--chat-ease-expo)] touch:[transition:transform_240ms_var(--chat-ease-expo)]',
  'fab-lock-shift-end':
    'pointer-fine:group-hover:[transform:translate(1.0625rem,-1rem)] group-focus-visible:[transform:translate(1.0625rem,-1rem)] touch:[transform:translate(1.0625rem,-1rem)]',
  'fab-lock-shift-start':
    'pointer-fine:group-hover:[transform:translate(0.6875rem,-1rem)] group-focus-visible:[transform:translate(0.6875rem,-1rem)] touch:[transform:translate(0.6875rem,-1rem)]',
  'fab-lock-chrome-motion':
    '[transition:opacity_120ms_var(--chat-ease)_120ms] pointer-fine:group-hover:opacity-0 group-focus-visible:opacity-0 touch:opacity-0 pointer-fine:group-hover:[transition:opacity_120ms_var(--chat-ease)] group-focus-visible:[transition:opacity_120ms_var(--chat-ease)] touch:[transition:opacity_120ms_var(--chat-ease)]',
  'fab-lock-icon-motion':
    '[transform:scale(0.75)] [transition:transform_240ms_var(--chat-ease-expo)_120ms] pointer-fine:group-hover:[transition:transform_240ms_var(--chat-ease-expo)] group-focus-visible:[transition:transform_240ms_var(--chat-ease-expo)] touch:[transition:transform_240ms_var(--chat-ease-expo)] pointer-fine:group-hover:[transform:none] group-focus-visible:[transform:none] touch:[transform:none]',
  'fab-unauthorized-track-motion':
    'grid-cols-[0fr] [transition:grid-template-columns_240ms_var(--chat-ease-expo)_120ms] pointer-fine:group-hover:[transition:grid-template-columns_240ms_var(--chat-ease-expo)] group-focus-visible:[transition:grid-template-columns_240ms_var(--chat-ease-expo)] touch:[transition:grid-template-columns_240ms_var(--chat-ease-expo)] pointer-fine:group-hover:grid-cols-[1fr] group-focus-visible:grid-cols-[1fr] touch:grid-cols-[1fr]',
  'fab-unauthorized-motion':
    'invisible opacity-0 [transition:opacity_120ms_var(--chat-ease),visibility_0s_linear_120ms] pointer-fine:group-hover:visible group-focus-visible:visible touch:visible pointer-fine:group-hover:opacity-100 group-focus-visible:opacity-100 touch:opacity-100 pointer-fine:group-hover:[transition:opacity_200ms_var(--chat-ease)_120ms,visibility_0s] group-focus-visible:[transition:opacity_200ms_var(--chat-ease)_120ms,visibility_0s] touch:[transition:opacity_200ms_var(--chat-ease)_120ms,visibility_0s]',
  'fab-press': 'active:[transform:translateY(0)_scale(0.94)]',
  'edge-lock-track':
    'grid place-items-center [transition:grid-template-rows_240ms_var(--chat-ease-expo),grid-template-columns_240ms_var(--chat-ease-expo),opacity_120ms_var(--chat-ease)] motion-reduce:transition-none',
  'edge-lock-shown': 'grid-rows-[1fr] grid-cols-[1fr] opacity-100',
  'edge-lock-gone': 'grid-rows-[0fr] grid-cols-[0fr] opacity-0',
  'edge-label-ring':
    'group-focus-visible:[outline:0.125rem_solid_var(--chat-accent)] group-focus-visible:[outline-offset:0.125rem]',
  'edge-label-motion':
    'grid grid-cols-[0fr] [transition:grid-template-columns_240ms_var(--chat-ease-expo)] pointer-fine:group-hover:grid-cols-[1fr] group-focus-visible:grid-cols-[1fr] motion-reduce:transition-none',
} satisfies StaticShortcutMap
