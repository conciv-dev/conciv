import {Show, onMount, type JSX} from 'solid-js'
import {useRouter, type ErrorComponentProps} from '@tanstack/solid-router'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {Icon} from '@conciv/ui-kit-chat'
import {Button, ButtonLabel, Empty, buttonClass} from '@conciv/ui-kit-system'
import {Link} from '../lib/link.js'
import {usePanelOpen} from '../lib/panel.js'
import {useRouteRetry} from './route-error.js'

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

export function AddressNotFound(): JSX.Element {
  const router = useRouter()
  const open = usePanelOpen()

  onMount(() => {
    if (!open()) return
    void router.navigate({
      to: '.',
      search: (prev: Record<string, unknown>) => ({...prev, open: undefined}),
      replace: true,
      state: SYSTEM_MOVE,
    })
  })

  return <SessionNotFound />
}

export function SessionLoadError(props: ErrorComponentProps): JSX.Element {
  const {classification, retry} = useRouteRetry(() => props.error)
  return (
    <Empty.Root>
      <Empty.Header>
        <Empty.Media variant="icon">
          <Icon name="triangle-alert" />
        </Empty.Media>
        <Empty.Title>This session couldn't load</Empty.Title>
        <Empty.Description>{classification().message}</Empty.Description>
        <Show when={classification().fix}>{(fix) => <Empty.Description>{fix()}</Empty.Description>}</Show>
      </Empty.Header>
      <Empty.Content>
        <Button variant="outline" class="min-h-11" onClick={() => void retry()}>
          <ButtonLabel>Retry</ButtonLabel>
        </Button>
        <Link to="/panel" class={buttonClass({variant: 'outline', class: 'min-h-11'})}>
          <ButtonLabel>New session</ButtonLabel>
        </Link>
      </Empty.Content>
    </Empty.Root>
  )
}
