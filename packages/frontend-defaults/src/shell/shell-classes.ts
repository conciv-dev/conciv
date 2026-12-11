export const SKELETON_PULSE = 'animate-pulse animate-duration-[1.2s] motion-reduce:animate-none'

export const SKELETON = `[background-image:linear-gradient(90deg,var(--chat-fill)_25%,var(--chat-fill-strong)_50%,var(--chat-fill)_75%)] [background-size:200%_100%] ${SKELETON_PULSE}`

export const HIGHLIGHT_MARKS =
  '[&_mark]:bg-primary-soft [&_mark]:color-base [&_mark]:rounded-xs [&_mark]:[box-shadow:inset_0_-1px_var(--chat-accent)] [&_mark]:animate-chat-mark-in [&_mark]:animate-duration-200 [&_mark]:animate-ease-out [&_mark]:motion-reduce:animate-none'
