import {splitProps, type JSX} from 'solid-js'
import {CapText} from './cap-text.js'

const KEYCAP =
  'inline-flex items-center leading-none pad-optical-1 rounded-0.4em text-chat-xs font-medium tabular-nums tracking-wide font-inherit kbd-face'

export function Kbd(props: JSX.HTMLAttributes<HTMLElement>): JSX.Element {
  const [local, rest] = splitProps(props, ['class', 'children'])
  return (
    <kbd {...rest} class={`${KEYCAP}  ${local.class ?? ''}`}>
      <CapText>{local.children}</CapText>
    </kbd>
  )
}
