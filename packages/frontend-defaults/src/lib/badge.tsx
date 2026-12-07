import type {JSX} from 'solid-js'

const BADGE =
  'inline-flex items-center min-w-0 pad-optical-1.5 rounded-chat-chip border border-chat-line-2 font-chat-mono text-chat-micro font-normal uppercase tracking-widest text-chat-text-2'

const LABEL = 'block min-w-0 truncate text-cap-box'

export function Badge(props: {children: JSX.Element}): JSX.Element {
  return (
    <span class={BADGE}>
      <span class={LABEL}>{props.children}</span>
    </span>
  )
}
