import type {JSX} from 'solid-js'

const BADGE =
  'min-w-0 truncate py-px px-1.25 rounded-chat-chip border border-chat-line-2 font-chat-mono text-chat-micro leading-inherit font-normal uppercase tracking-widest text-chat-text-2'

export function Badge(props: {children: JSX.Element}): JSX.Element {
  return <span class={BADGE}>{props.children}</span>
}
