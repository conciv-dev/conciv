import {useRouter, type ErrorComponentProps} from '@tanstack/solid-router'
import {Show, createMemo, onCleanup, onMount, type Accessor, type JSX} from 'solid-js'
import type {TrustListener} from '@conciv/client'
import {Icon} from '@conciv/ui-kit-chat'
import {Button, ButtonLabel, Empty, buttonClass} from '@conciv/ui-kit-system'
import {useEngine} from '../app/engine-provider.js'
import {useLogin} from '../app/login-provider.js'
import {Link} from '../lib/link.js'
import {ErrorScreen} from './error-screen.js'
import {classifyRpcError, rpcErrorCode, type RpcErrorClassification} from './rpc-error-message.js'

const ENGINE_UNREACHABLE_MESSAGE = "conciv couldn't reach the engine. Check that the dev server is still running."
const GENERIC_ERROR_MESSAGE = 'Something went wrong. Try again.'
const RECOVER_CLASS = buttonClass({variant: 'outline', class: 'min-h-11'})

function useRouteRetry(error: () => unknown): {
  classification: Accessor<RpcErrorClassification>
  retry: () => Promise<void>
} {
  const router = useRouter()
  const {engine} = useEngine()
  const login = useLogin()
  const classification = createMemo<RpcErrorClassification>(() =>
    classifyRpcError(error(), ENGINE_UNREACHABLE_MESSAGE, GENERIC_ERROR_MESSAGE),
  )
  const retry = async (): Promise<void> => {
    if (classification().transportFailure) engine()?.connection.reset()
    await login?.requestTrust()
    await router.invalidate()
  }
  const onTrustChange: TrustListener = (status, previous) => {
    if (status === 'trusted' && previous !== 'trusted') void retry()
  }
  const onReachable = (reachable: boolean): void => {
    if (reachable) void retry()
  }
  onMount(() => {
    const connection = engine()?.connection
    if (connection === undefined) return
    if (classification().transportFailure) onCleanup(connection.subscribeReachability(onReachable))
    if (connection.trust.isTrusted() && rpcErrorCode(error()) === 'UNAUTHORIZED') void retry()
    onCleanup(connection.trust.subscribe(onTrustChange))
  })
  return {classification, retry}
}

export function RouteError(props: ErrorComponentProps): JSX.Element {
  const {classification, retry} = useRouteRetry(() => props.error)
  return <ErrorScreen message={classification().message} detail={classification().fix} onRetry={() => void retry()} />
}

function NotFoundScreen(props: {
  class?: string
  recover: (hold: (element: HTMLAnchorElement) => void) => JSX.Element
}): JSX.Element {
  let newSession: HTMLAnchorElement | undefined
  onMount(() => newSession?.focus())
  return (
    <Empty.Root class={props.class}>
      <Empty.Header>
        <Empty.Media variant="icon">
          <Icon name="message-square" />
        </Empty.Media>
        <Empty.Title>This session doesn't exist</Empty.Title>
        <Empty.Description>The link may be wrong, or the session was deleted.</Empty.Description>
      </Empty.Header>
      <Empty.Content>
        {props.recover((element) => {
          newSession = element
        })}
      </Empty.Content>
    </Empty.Root>
  )
}

export function SessionNotFound(): JSX.Element {
  return (
    <NotFoundScreen
      recover={(hold) => (
        <Link to="/panel" ref={hold} class={RECOVER_CLASS}>
          <ButtonLabel>New session</ButtonLabel>
        </Link>
      )}
    />
  )
}

export function AddressNotFound(): JSX.Element {
  return (
    <NotFoundScreen
      class="pointer-events-auto"
      recover={(hold) => (
        <Link to="/panel" search={{open: true}} ref={hold} class={RECOVER_CLASS}>
          <ButtonLabel>New session</ButtonLabel>
        </Link>
      )}
    />
  )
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
        <Link to="/panel" class={RECOVER_CLASS}>
          <ButtonLabel>New session</ButtonLabel>
        </Link>
      </Empty.Content>
    </Empty.Root>
  )
}
