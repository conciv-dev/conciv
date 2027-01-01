import {reportFault} from './engine-unreachable.js'
import {
  type ConnectionEffect,
  type ConnectionSignal,
  type ConnectionState,
  type PageEvent,
  transitionPage,
} from './engine-connection-machine.js'

export type SignalListener = (signal: ConnectionSignal) => void

export type ReachabilityListener = (reachable: boolean) => void

export type ConnectionStore = {
  readonly current: () => ConnectionState
  readonly dispatch: (event: PageEvent) => void
  readonly waitFor: (ready: (state: ConnectionState) => boolean, signal?: AbortSignal) => Promise<ConnectionState>
  readonly onSignal: (listener: SignalListener) => () => void
  readonly onReachable: (listener: ReachabilityListener) => () => void
}

type Waiter = {
  readonly ready: (state: ConnectionState) => boolean
  readonly settle: () => void
}

function isolated(run: () => void): void {
  try {
    run()
  } catch (error) {
    reportFault(error)
  }
}

function deliver<A>(listeners: ReadonlySet<(value: A) => void>, value: A): void {
  for (const listener of listeners) isolated(() => listener(value))
}

export function makeConnectionStore(
  initial: ConnectionState,
  perform: (effect: ConnectionEffect) => void,
): ConnectionStore {
  const held: {state: ConnectionState; visible: boolean; reachable: boolean | undefined} = {
    state: initial,
    visible: true,
    reachable: undefined,
  }
  const waiters = new Set<Waiter>()
  const signalListeners = new Set<SignalListener>()
  const reachabilityListeners = new Set<ReachabilityListener>()

  const announceReach = (): void => {
    if (held.state.attempt < 1) return
    const reachable = held.state.socket === 'open'
    if (held.reachable === reachable) return
    held.reachable = reachable
    deliver(reachabilityListeners, reachable)
  }

  const dispatch = (event: PageEvent): void => {
    const next = transitionPage({connection: held.state, visible: held.visible}, event)
    held.visible = next.state.visible
    if (next.state.connection !== held.state) {
      held.state = next.state.connection
      for (const waiter of waiters) if (waiter.ready(held.state)) waiter.settle()
      announceReach()
    }
    for (const effect of next.effects) {
      if (effect.type === 'publish') deliver(signalListeners, effect.signal)
      else isolated(() => perform(effect))
    }
  }

  const waitFor = (ready: (state: ConnectionState) => boolean, signal?: AbortSignal): Promise<ConnectionState> =>
    new Promise((resolve, reject) => {
      if (ready(held.state)) {
        resolve(held.state)
        return
      }
      if (signal?.aborted === true) {
        reject(signal.reason)
        return
      }
      const waiter: Waiter = {
        ready,
        settle: () => {
          waiters.delete(waiter)
          signal?.removeEventListener('abort', abandon)
          resolve(held.state)
        },
      }
      function abandon(): void {
        waiters.delete(waiter)
        reject(signal?.reason)
      }
      waiters.add(waiter)
      signal?.addEventListener('abort', abandon, {once: true})
    })

  return {
    current: () => held.state,
    dispatch,
    waitFor,
    onSignal: (listener) => {
      signalListeners.add(listener)
      return () => signalListeners.delete(listener)
    },
    onReachable: (listener) => {
      reachabilityListeners.add(listener)
      return () => reachabilityListeners.delete(listener)
    },
  }
}
