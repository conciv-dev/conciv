import {splitProps, type JSX} from 'solid-js'
import {CapText} from './cap-text.js'
import {cn} from './utils/cn.js'

const KEYCAP =
  'inline-flex items-center leading-none pad-optical-1 rounded-0.4em text-xs font-medium tabular-nums tracking-wide font-inherit color-muted bg-active [box-shadow:inset_0_-1px_0_var(--chat-fill-strong)]'

export function Kbd(props: JSX.HTMLAttributes<HTMLElement>): JSX.Element {
  const [local, rest] = splitProps(props, ['class', 'children'])
  return (
    <kbd {...rest} class={cn(KEYCAP, local.class)}>
      <CapText>{local.children}</CapText>
    </kbd>
  )
}
