import {onMount, type JSX} from 'solid-js'
import {Icon} from '@conciv/ui-kit-chat'
import {ButtonLabel, Empty, buttonClass} from '@conciv/ui-kit-system'
import {Link} from '../lib/link.js'

export function SessionNotFound(): JSX.Element {
  let newSession: HTMLAnchorElement | undefined
  onMount(() => newSession?.focus())
  return (
    <Empty.Root>
      <Empty.Header>
        <Empty.Media variant="icon">
          <Icon name="message-square" />
        </Empty.Media>
        <Empty.Title>This session doesn't exist</Empty.Title>
        <Empty.Description>The link may be wrong, or the session was deleted.</Empty.Description>
      </Empty.Header>
      <Empty.Content>
        <Link
          to="/panel"
          ref={(element) => {
            newSession = element
          }}
          class={buttonClass({variant: 'outline', class: 'min-h-11'})}
        >
          <ButtonLabel>New session</ButtonLabel>
        </Link>
      </Empty.Content>
    </Empty.Root>
  )
}
