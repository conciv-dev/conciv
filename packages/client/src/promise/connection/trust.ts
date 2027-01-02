import type {Log} from 'evlog'
import type {RpcClientContext} from './link.js'
import type {RouterContractClient} from '@orpc/contract'
import type {EngineConnectionTimings} from './timings.js'
import {type ClientLink, createORPCClient} from '@orpc/client'
import {contract, type ExchangeResult} from '@conciv/protocol'
import {isEngineUnreachable, reportFault, unauthorized} from './unreachable.js'
import {type EngineTokenSource, readStoredToken, sourcedToken} from './token.js'

export type TrustStatus = 'checking' | 'trusted' | 'untrusted' | 'revoked' | 'unreachable'

export type TrustState = {readonly trust: TrustStatus; readonly token: string | undefined}

export type TrustEvent =
  | {readonly type: 'trusted'; readonly token: string | undefined}
  | {readonly type: 'trust-refused'; readonly token: string | undefined}
  | {readonly type: 'trust-unanswered'}
  | {readonly type: 'unauthorized'; readonly token: string | undefined}
  | {readonly type: 'token-stored'}
  | {readonly type: 'revoked'}
  | {readonly type: 'gone'}

export type TrustEffect =
  | {readonly type: 'store-token'; readonly token: string}
  | {readonly type: 'forget-token'; readonly token: string}
  | {readonly type: 'status'; readonly status: TrustStatus; readonly previous: TrustStatus}
  | {readonly type: 'check-stored-token'}
  | {readonly type: 'ask-trust'}

export type TrustTransition = {readonly state: TrustState; readonly effects: readonly TrustEffect[]}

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

export function createTrustState(token: string | undefined): TrustState {
  return {trust: 'checking', token}
}

function unchanged(state: TrustState): TrustTransition {
  return {state, effects: []}
}

function withTrust(state: TrustState, trust: TrustStatus): TrustTransition {
  if (state.trust === trust) return unchanged(state)
  return {state: {...state, trust}, effects: [{type: 'status', status: trust, previous: state.trust}]}
}

function refusedStatus(token: string | undefined): TrustStatus {
  return token === undefined || token === '' ? 'untrusted' : 'revoked'
}

function distrust(state: TrustState, refused: string | undefined): TrustTransition {
  if (state.trust === 'checking' || refused !== state.token) return unchanged(state)
  if (refused === undefined && state.trust === 'revoked') return unchanged(state)
  const next = withTrust({...state, token: undefined}, refusedStatus(refused))
  const forget: TrustEffect[] = state.token === undefined ? [] : [{type: 'forget-token', token: state.token}]
  return {state: next.state, effects: [...forget, ...next.effects]}
}

function refuse(state: TrustState, token: string | undefined): TrustTransition {
  if (state.trust === 'trusted' && state.token !== token) return unchanged(state)
  const next = withTrust({...state, token: state.token === token ? undefined : state.token}, refusedStatus(token))
  const forget: TrustEffect[] = token === undefined ? [] : [{type: 'forget-token', token}]
  return {state: next.state, effects: [...forget, ...next.effects]}
}

function trustWith(state: TrustState, token: string | undefined): TrustTransition {
  const next = withTrust({...state, token}, 'trusted')
  const store: TrustEffect[] = token === undefined ? [] : [{type: 'store-token', token}]
  return {state: next.state, effects: [...store, ...next.effects]}
}

function checkStoredToken(state: TrustState): TrustTransition {
  if (state.trust === 'trusted') return unchanged(state)
  return {state, effects: [{type: 'check-stored-token'}]}
}

export function transitionTrust(state: TrustState, event: TrustEvent): TrustTransition {
  switch (event.type) {
    case 'trusted':
      return trustWith(state, event.token)
    case 'trust-refused':
      return refuse(state, event.token)
    case 'unauthorized':
      return distrust(state, event.token)
    case 'revoked':
      return distrust(state, state.token)
    case 'trust-unanswered':
      return state.trust === 'checking' ? withTrust(state, 'unreachable') : unchanged(state)
    case 'token-stored':
      return checkStoredToken(state)
    case 'gone':
      return withTrust(state, 'unreachable')
  }
}

export type TrustStore = {
  readonly current: () => TrustState
  readonly dispatch: (event: TrustEvent) => void
  readonly perform: (effect: TrustEffect) => void
  readonly subscribe: (listener: TrustListener) => () => void
}

export function makeTrustStore(
  initial: TrustState,
  carry: (effect: Exclude<TrustEffect, {type: 'status'}>) => void,
  log: Log | undefined,
): TrustStore {
  const listeners = new Set<TrustListener>()
  const held: {state: TrustState} = {state: initial}

  const perform = (effect: TrustEffect): void => {
    if (effect.type !== 'status') {
      carry(effect)
      return
    }
    for (const listener of listeners) {
      try {
        listener(effect.status, effect.previous)
      } catch (error) {
        reportFault(log, {message: '[conciv] a connection listener failed', action: 'engine', cause: error})
      }
    }
  }

  return {
    current: () => held.state,
    perform,
    dispatch: (event) => {
      const next = transitionTrust(held.state, event)
      held.state = next.state
      for (const effect of next.effects) perform(effect)
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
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

export type EngineTrustSetup = {
  readonly key: string
  readonly store: TrustStore
  readonly link: ClientLink<RpcClientContext>
  readonly timings: EngineConnectionTimings
  readonly tokenSource: EngineTokenSource | undefined
  readonly log: Log | undefined
}

export function makeEngineTrust(setup: EngineTrustSetup): EngineTrust {
  const {key, store, timings, log} = setup
  const auth = createORPCClient<RouterContractClient<typeof contract, RpcClientContext>>(setup.link).auth
  const held: {asking: Promise<boolean> | undefined} = {asking: undefined}

  const answered = <A>(call: (signal: AbortSignal) => Promise<A>): Promise<A> =>
    call(AbortSignal.timeout(timings.authTimeoutMs))

  const trustAnswer = async (token: string | undefined): Promise<boolean> => {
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
    const sourced = await sourcedToken(source, log)
    if (sourced === undefined) return settle(heldToken, false)
    if (await trustAnswer(sourced)) return settle(sourced, true)
    settle(heldToken, false)
    return settle(sourced, false)
  }

  const ask = async (storedOnly: boolean): Promise<boolean> => {
    const heldToken = store.current().token ?? readStoredToken(key, log)
    const source = setup.tokenSource
    try {
      if (source === undefined) return await askWithToken(heldToken)
      return await askHeldThenSource(heldToken, source, storedOnly)
    } catch (error) {
      if (!isEngineUnreachable(error))
        reportFault(log, {
          message: '[conciv] the dev server could not be reached for the trust check',
          action: 'engine',
          cause: error,
        })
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
    subscribe: store.subscribe,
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
