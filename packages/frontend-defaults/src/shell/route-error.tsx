import {useRouter, type ErrorComponentProps} from '@tanstack/solid-router'
import {createMemo, onCleanup, onMount, type Accessor, type JSX} from 'solid-js'
import type {TrustListener} from '@conciv/client'
import {useEngine} from '../app/engine-provider.js'
import {useLogin} from '../app/login-provider.js'
import {ErrorScreen} from './error-screen.js'
import {classifyRpcError, rpcErrorCode, type RpcErrorClassification} from './rpc-error-message.js'

const ENGINE_UNREACHABLE_MESSAGE = "conciv couldn't reach the engine. Check that the dev server is still running."
const GENERIC_ERROR_MESSAGE = 'Something went wrong. Try again.'

export function useRouteRetry(error: () => unknown): {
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
  return {classification, retry}
}

export function RouteError(props: ErrorComponentProps): JSX.Element {
  const {engine} = useEngine()
  const {classification, retry} = useRouteRetry(() => props.error)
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
    if (connection.trust.isTrusted() && rpcErrorCode(props.error) === 'UNAUTHORIZED') void retry()
    onCleanup(connection.trust.subscribe(onTrustChange))
  })
  return <ErrorScreen message={classification().message} detail={classification().fix} onRetry={() => void retry()} />
}
