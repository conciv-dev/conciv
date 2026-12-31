import type {RpcClientContext} from './engine-link.js'
import type {RouterContractClient} from '@orpc/contract'
import {type ClientLink, createORPCClient} from '@orpc/client'
import {contract, type ExchangeResult} from '@conciv/protocol'
import type {ConnectionStore} from './engine-connection-state.js'
import {type EngineTokenSource, readStoredToken, sourcedToken} from './engine-token.js'
import type {EngineConnectionTimings, TrustStatus} from './engine-connection-machine.js'
import {
  engineUnreachable,
  isEngineUnreachable,
  reportFault,
  SOCKET_NOT_OPEN_MESSAGE,
  unauthorized,
} from './engine-unreachable.js'

export type TrustListener = (status: TrustStatus, previous: TrustStatus) => void

export type EngineTrust = {
  isTrusted: () => boolean
  status: () => TrustStatus
  subscribe: (listener: TrustListener) => () => void
  requestTrust: (options?: {storedOnly?: boolean}) => Promise<boolean>
  requestTrustWithToken: (token: string) => Promise<boolean>
  requestTrustWithCode: (code: string) => Promise<ExchangeResult>
  requestAuthCode: (options?: {reissue?: boolean}) => Promise<void>
}

export type EngineTrustSetup = {
  readonly key: string
  readonly store: ConnectionStore
  readonly link: ClientLink<RpcClientContext>
  readonly timings: EngineConnectionTimings
  readonly tokenSource: EngineTokenSource | undefined
}

function isTrusted(status: TrustStatus): boolean {
  return status === 'trusted'
}

export function trustedAgain(
  trust: EngineTrust | undefined,
  signal: AbortSignal | undefined,
  ready: (status: TrustStatus) => boolean = isTrusted,
): Promise<void> {
  if ((trust !== undefined && ready(trust.status())) || signal?.aborted === true) return Promise.resolve()
  return new Promise((resolve) => {
    const settle = (): void => {
      stopTrust()
      signal?.removeEventListener('abort', settle)
      resolve()
    }
    const stopTrust =
      trust?.subscribe((status) => {
        if (ready(status)) settle()
      }) ?? (() => {})
    signal?.addEventListener('abort', settle)
  })
}

export function makeEngineTrust(setup: EngineTrustSetup): EngineTrust {
  const {key, store, timings} = setup
  const auth = createORPCClient<RouterContractClient<typeof contract, RpcClientContext>>(setup.link).auth
  const held: {asking: Promise<boolean> | undefined} = {asking: undefined}

  const answered = <A>(call: (signal: AbortSignal) => Promise<A>): Promise<A> =>
    call(AbortSignal.timeout(timings.authTimeoutMs))

  const socketOpen = async (): Promise<void> => {
    store.dispatch({type: 'socket-needed'})
    const reached = await store.waitFor(
      (next) => next.socket === 'open' || next.socket === 'disposed' || (next.socket === 'waiting' && next.retries > 0),
    )
    if (reached.socket === 'waiting') throw engineUnreachable(SOCKET_NOT_OPEN_MESSAGE)
  }

  const trustAnswer = async (token: string | undefined): Promise<boolean> => {
    await socketOpen()
    const asked = await answered((signal) => auth.trust({token}, {signal, context: {retry: 0}})).catch(
      (error: unknown) => {
        if (unauthorized(error)) return {trusted: false}
        throw error
      },
    )
    return asked.trusted
  }

  const settle = (token: string | undefined, trusted: boolean): boolean => {
    store.dispatch(trusted ? {type: 'trusted', token} : {type: 'trust-refused', token})
    return trusted
  }

  const askWithToken = async (token: string | undefined): Promise<boolean> => settle(token, await trustAnswer(token))

  const askHeldThenSource = async (
    heldToken: string | undefined,
    source: EngineTokenSource,
    storedOnly: boolean,
  ): Promise<boolean> => {
    if (await trustAnswer(heldToken)) return settle(heldToken, true)
    if (storedOnly) return false
    const sourced = await sourcedToken(source)
    if (sourced === undefined) return settle(heldToken, false)
    if (await trustAnswer(sourced)) return settle(sourced, true)
    settle(heldToken, false)
    return settle(sourced, false)
  }

  const ask = async (storedOnly: boolean): Promise<boolean> => {
    const heldToken = store.current().token ?? readStoredToken(key)
    const source = setup.tokenSource
    try {
      if (source === undefined) return await askWithToken(heldToken)
      return await askHeldThenSource(heldToken, source, storedOnly)
    } catch (error) {
      if (!isEngineUnreachable(error)) reportFault(error)
      store.dispatch({type: 'trust-unanswered'})
      return false
    }
  }

  const pending = (asked: () => Promise<boolean>): Promise<boolean> => {
    const answer = asked().finally(() => {
      if (held.asking === answer) held.asking = undefined
    })
    held.asking = answer
    return answer
  }

  return {
    isTrusted: () => store.current().trust === 'trusted',
    status: () => store.current().trust,
    subscribe: (listener) =>
      store.onSignal((signal) => {
        if (signal.type === 'status') listener(signal.status, signal.previous)
      }),
    requestTrust: (options = {}) => {
      if (store.current().trust === 'trusted') return Promise.resolve(true)
      const answer = held.asking ?? pending(() => ask(options.storedOnly ?? false))
      return answer.catch(() => false)
    },
    requestTrustWithToken: (token) => pending(() => askWithToken(token)),
    requestTrustWithCode: async (code) => {
      const result = await answered((signal) => auth.exchange({code}, {signal}))
      if (result.type === 'trusted') store.dispatch(result)
      return result
    },
    requestAuthCode: async (options = {}) => {
      await answered((signal) => auth.requestCode({reissue: options.reissue ?? false}, {signal}))
    },
  }
}
