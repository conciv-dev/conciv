import {isEqual, omit} from 'es-toolkit'
import {widgetPluginErrors} from '@conciv/errors'

export const WATCH_RETRY_MS = 1_000

export const LIST_TIMEOUT_MS = 30_000

export type HostEndpoint = {
  readonly url: string
  readonly authorization: string | undefined
}

type HostWatch =
  | {readonly status: 'idle'}
  | {readonly status: 'streaming'; readonly attempt: number}
  | {readonly status: 'retrying'; readonly attempt: number}

type HostList =
  | {readonly status: 'idle'}
  | {readonly status: 'listing'; readonly attempt: number; readonly queued: boolean}

type HostShared = {
  readonly nextAttempt: number
  readonly retries: number
  readonly watchCause?: unknown
  readonly listFailures: number
  readonly listCause?: unknown
}

type HostState =
  | ({readonly status: 'stopped'} & HostShared)
  | ({
      readonly status: 'following'
      readonly endpoint: HostEndpoint | undefined
      readonly watch: HostWatch
      readonly list: HostList
    } & HostShared)

export type HostEvent<Listing> =
  | {readonly type: 'started'; readonly endpoint: HostEndpoint | undefined; readonly quitting: boolean}
  | {readonly type: 'resumed'; readonly endpoint: HostEndpoint | undefined; readonly quitting: boolean}
  | {readonly type: 'stopped'}
  | {readonly type: 'endpoint.changed'; readonly endpoint: HostEndpoint | undefined; readonly quitting: boolean}
  | {readonly type: 'watch.ended'; readonly attempt: number; readonly cause: unknown; readonly quitting: boolean}
  | {readonly type: 'watch.connected'; readonly attempt: number; readonly quitting: boolean}
  | {readonly type: 'watch.retry-due'; readonly attempt: number; readonly quitting: boolean}
  | {readonly type: 'relist.requested'; readonly watchAttempt: number; readonly quitting: boolean}
  | {readonly type: 'list.succeeded'; readonly attempt: number; readonly listing: Listing; readonly quitting: boolean}
  | {readonly type: 'list.failed'; readonly attempt: number; readonly cause: unknown; readonly quitting: boolean}
  | {readonly type: 'list.timed-out'; readonly attempt: number; readonly quitting: boolean}

export type HostCommand<Listing> =
  | {readonly type: 'subscribe-credentials'}
  | {readonly type: 'unsubscribe-credentials'}
  | {readonly type: 'start-watch'; readonly attempt: number; readonly endpoint: HostEndpoint}
  | {readonly type: 'schedule-watch-retry'; readonly attempt: number; readonly delayMs: number}
  | {readonly type: 'cancel-watch'}
  | {
      readonly type: 'start-list'
      readonly attempt: number
      readonly endpoint: HostEndpoint
      readonly timeoutMs: number
    }
  | {readonly type: 'cancel-list'}
  | {readonly type: 'apply-listing'; readonly listing: Listing}
  | {readonly type: 'release-first-listing'; readonly failed: boolean}
  | {readonly type: 'log-list-error'; readonly cause: unknown}
  | {readonly type: 'log-repeated-list-failures'; readonly failures: number}
  | {readonly type: 'log-watch-retry'; readonly attempt: number; readonly cause: unknown}
  | {readonly type: 'log-watch-reconnected'; readonly retries: number}

type HostTransition<Listing> = {
  readonly state: HostState
  readonly commands: readonly HostCommand<Listing>[]
}

type Following = Extract<HostState, {status: 'following'}>

function failureDetails(error: Error) {
  return omit(Object.getOwnPropertyDescriptors(error), ['stack'])
}

export function sameFailure(previous: unknown, cause: unknown): boolean {
  if (Object.is(previous, cause)) return true
  if (!(previous instanceof Error && cause instanceof Error)) return false
  return (
    previous.name === cause.name &&
    previous.message === cause.message &&
    Object.is(previous.cause, cause.cause) &&
    isEqual(failureDetails(previous), failureDetails(cause))
  )
}

export function createHostState(): HostState {
  return {status: 'stopped', nextAttempt: 1, retries: 0, listFailures: 0}
}

export function transitionHost<Listing>(state: HostState, event: HostEvent<Listing>): HostTransition<Listing> {
  switch (event.type) {
    case 'resumed':
      return transitionHost<Listing>(state, {...event, type: 'started'})

    case 'started':
      if (state.status === 'following') return follow(state, event.endpoint, event.quitting)

      if (event.quitting) return unchanged(state)

      return follow(
        {...state, status: 'following', endpoint: undefined, watch: IDLE_WATCH, list: IDLE_LIST},
        event.endpoint,
        false,
        [{type: 'subscribe-credentials'}],
      )

    case 'stopped':
      if (state.status === 'stopped') return unchanged(state)

      return {
        state: {
          status: 'stopped',
          nextAttempt: state.nextAttempt,
          retries: state.retries,
          watchCause: state.watchCause,
          listFailures: 0,
        },
        commands: [
          {type: 'unsubscribe-credentials'},
          ...cancelled<Listing>(state),
          ...repeatedListFailures<Listing>(state.listFailures),
        ],
      }
  }

  if (state.status !== 'following') return unchanged(state)

  if (event.type === 'endpoint.changed') return follow(state, event.endpoint, event.quitting)

  if (event.type === 'watch.ended' || event.type === 'watch.retry-due' || event.type === 'watch.connected')
    return advanceWatch(state, event)

  return advanceList(state, event)
}

type EventOf<Listing, Type extends HostEvent<Listing>['type']> = Extract<HostEvent<Listing>, {type: Type}>

type WatchEvent = EventOf<never, 'watch.ended' | 'watch.retry-due' | 'watch.connected'>

type ListEvent<Listing> = EventOf<Listing, 'relist.requested' | 'list.succeeded' | 'list.failed' | 'list.timed-out'>

function advanceWatch<Listing>(state: Following, event: WatchEvent): HostTransition<Listing> {
  if (event.type === 'watch.ended') return watchEnded(state, event)

  if (event.type === 'watch.connected') return watchConnected(state, event)

  return watchRetryDue(state, event)
}

function advanceList<Listing>(state: Following, event: ListEvent<Listing>): HostTransition<Listing> {
  if (event.type === 'relist.requested') return relistRequested(state, event)

  if (event.type === 'list.succeeded') return listSucceeded(state, event)

  return listFailed(state, event)
}

function watchEnded<Listing>(state: Following, event: EventOf<never, 'watch.ended'>): HostTransition<Listing> {
  if (state.watch.status !== 'streaming' || state.watch.attempt !== event.attempt) return unchanged(state)
  const next = {...state, retries: state.retries + 1, watchCause: event.cause}

  const logged: HostCommand<Listing>[] =
    event.cause !== undefined && !sameFailure(state.watchCause, event.cause)
      ? [{type: 'log-watch-retry', attempt: event.attempt, cause: event.cause}]
      : []

  if (event.quitting) return {state: {...next, watch: IDLE_WATCH}, commands: logged}
  const attempt = state.nextAttempt

  return {
    state: {...next, nextAttempt: attempt + 1, watch: {status: 'retrying', attempt}},
    commands: [...logged, {type: 'schedule-watch-retry', attempt, delayMs: WATCH_RETRY_MS}],
  }
}

function watchConnected<Listing>(state: Following, event: EventOf<never, 'watch.connected'>): HostTransition<Listing> {
  if (!isCurrentHostWatch(state, event.attempt) || state.retries === 0) return unchanged(state)

  return {
    state: {...state, retries: 0, watchCause: undefined},
    commands: state.retries > 1 ? [{type: 'log-watch-reconnected', retries: state.retries}] : [],
  }
}

function watchRetryDue<Listing>(state: Following, event: EventOf<never, 'watch.retry-due'>): HostTransition<Listing> {
  if (state.watch.status !== 'retrying' || state.watch.attempt !== event.attempt) return unchanged(state)

  if (event.quitting || !state.endpoint) return {state: {...state, watch: IDLE_WATCH}, commands: []}
  const attempt = state.nextAttempt

  return {
    state: {...state, nextAttempt: attempt + 1, watch: {status: 'streaming', attempt}},
    commands: [{type: 'start-watch', attempt, endpoint: state.endpoint}],
  }
}

function relistRequested<Listing>(
  state: Following,
  event: EventOf<never, 'relist.requested'>,
): HostTransition<Listing> {
  if (event.quitting || !state.endpoint) return unchanged(state)

  if (state.watch.status !== 'streaming' || state.watch.attempt !== event.watchAttempt) return unchanged(state)

  if (state.list.status === 'listing')
    return state.list.queued ? unchanged(state) : {state: {...state, list: {...state.list, queued: true}}, commands: []}

  return list(state, state.endpoint, [])
}

function listSucceeded<Listing>(state: Following, event: EventOf<Listing, 'list.succeeded'>): HostTransition<Listing> {
  if (!currentList(state, event.attempt)) return unchanged(state)

  if (event.quitting) return settleList(state, [], true)

  return settleList(
    {...state, listFailures: 0, listCause: undefined},
    [
      {type: 'apply-listing', listing: event.listing},
      {type: 'release-first-listing', failed: false},
      ...repeatedListFailures<Listing>(state.listFailures),
    ],
    false,
  )
}

function listFailed<Listing>(
  state: Following,
  event: EventOf<never, 'list.failed' | 'list.timed-out'>,
): HostTransition<Listing> {
  if (!currentList(state, event.attempt)) return unchanged(state)
  const cause =
    event.type === 'list.failed' ? event.cause : widgetPluginErrors.LIST_TIMED_OUT({milliseconds: LIST_TIMEOUT_MS})
  const commands: HostCommand<Listing>[] = []
  if (event.type === 'list.timed-out') commands.push({type: 'cancel-list'})
  if (state.listFailures === 0 || !sameFailure(state.listCause, cause)) commands.push({type: 'log-list-error', cause})
  commands.push({type: 'release-first-listing', failed: true})
  return settleList({...state, listFailures: state.listFailures + 1, listCause: cause}, commands, event.quitting)
}

export function isCurrentHostWatch(state: HostState, attempt: number) {
  return state.status === 'following' && state.watch.status === 'streaming' && state.watch.attempt === attempt
}

function sameHostEndpoint(first: HostEndpoint | undefined, second: HostEndpoint | undefined) {
  return first?.url === second?.url && first?.authorization === second?.authorization
}

const IDLE_WATCH: HostWatch = Object.freeze({status: 'idle'})

const IDLE_LIST: HostList = Object.freeze({status: 'idle'})

function currentList(state: Following, attempt: number) {
  return state.list.status === 'listing' && state.list.attempt === attempt
}

function follow<Listing>(
  state: Following,
  endpoint: HostEndpoint | undefined,
  quitting: boolean,
  before: readonly HostCommand<Listing>[] = [],
): HostTransition<Listing> {
  const same = sameHostEndpoint(state.endpoint, endpoint)

  if (quitting && same && state.watch.status === 'idle' && state.list.status === 'idle' && before.length === 0)
    return unchanged(state)
  const stopsList = quitting || !same

  const commands: HostCommand<Listing>[] = [
    ...before,
    ...(state.watch.status === 'idle' ? [] : [{type: 'cancel-watch' as const}]),
    ...(stopsList && state.list.status !== 'idle' ? [{type: 'cancel-list' as const}] : []),
  ]

  const listing = stopsList ? IDLE_LIST : state.list

  if (quitting || !endpoint) return {state: {...state, endpoint, watch: IDLE_WATCH, list: listing}, commands}
  const attempt = state.nextAttempt

  return {
    state: {...state, endpoint, nextAttempt: attempt + 1, watch: {status: 'streaming', attempt}, list: listing},
    commands: [...commands, {type: 'start-watch', attempt, endpoint}],
  }
}

function list<Listing>(
  state: Following,
  endpoint: HostEndpoint,
  before: readonly HostCommand<Listing>[],
): HostTransition<Listing> {
  const attempt = state.nextAttempt

  return {
    state: {...state, nextAttempt: attempt + 1, list: {status: 'listing', attempt, queued: false}},
    commands: [...before, {type: 'start-list', attempt, endpoint, timeoutMs: LIST_TIMEOUT_MS}],
  }
}

function settleList<Listing>(
  state: Following,
  commands: readonly HostCommand<Listing>[],
  quitting: boolean,
): HostTransition<Listing> {
  if (!quitting && state.list.status === 'listing' && state.list.queued && state.endpoint)
    return list(state, state.endpoint, commands)

  return {state: {...state, list: IDLE_LIST}, commands}
}

function repeatedListFailures<Listing>(failures: number): HostCommand<Listing>[] {
  return failures > 1 ? [{type: 'log-repeated-list-failures', failures}] : []
}

function cancelled<Listing>(state: Following): HostCommand<Listing>[] {
  return [
    ...(state.watch.status === 'idle' ? [] : [{type: 'cancel-watch' as const}]),
    ...(state.list.status === 'idle' ? [] : [{type: 'cancel-list' as const}]),
  ]
}

function unchanged<Listing>(state: HostState): HostTransition<Listing> {
  return {state, commands: []}
}
