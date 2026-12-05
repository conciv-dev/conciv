import {Effect, Scope} from 'effect'
import {log} from 'evlog'
import type {HistoryAdapter} from './adapter.js'
import {decodeStack, encodeStack} from './codec.js'
import {
  startHistoryPersist,
  transitionHistoryPersist,
  type HistoryPersistEffect,
  type HistoryPersistEvent,
} from './history-persist-machine.js'
import type {Stack} from './stack.js'

export type HistoryChange = {readonly stack: Stack; readonly user: boolean}

type Watch<T> = (listener: (value: T) => void) => () => void

type PersistHistoryInput = {
  readonly adapter: HistoryAdapter
  readonly changes: Watch<HistoryChange>
  readonly restore: (stack: Stack) => void
  readonly settled: () => void
  readonly trust: Watch<boolean>
}

function readEvent(adapter: HistoryAdapter): Effect.Effect<HistoryPersistEvent> {
  return adapter.read().pipe(
    Effect.flatMap(({value, created}) => {
      if (created) return Effect.succeed<HistoryPersistEvent>({type: 'read-done', stack: undefined})
      const decoded = decodeStack(value)
      if (decoded.ok) return Effect.succeed<HistoryPersistEvent>({type: 'read-done', stack: decoded.stack})
      return Effect.sync((): HistoryPersistEvent => {
        log.warn({action: 'persistence', message: 'the saved widget history does not decode', error: decoded.cause})
        return {type: 'read-done', stack: undefined}
      })
    }),
    Effect.catch((error) => Effect.succeed<HistoryPersistEvent>({type: 'read-failed', error})),
  )
}

function writeEvent(adapter: HistoryAdapter, stack: Stack): Effect.Effect<HistoryPersistEvent> {
  return adapter.write(encodeStack(stack)).pipe(
    Effect.map(({applied}): HistoryPersistEvent => ({type: 'write-done', applied})),
    Effect.catch((error) => Effect.succeed<HistoryPersistEvent>({type: 'write-failed', error})),
  )
}

function watchLeaving(left: () => void): () => void {
  if (typeof document === 'undefined') return () => {}
  const hidden = () => {
    if (document.visibilityState === 'hidden') left()
  }
  document.addEventListener('visibilitychange', hidden)
  window.addEventListener('pagehide', left)
  return () => {
    document.removeEventListener('visibilitychange', hidden)
    window.removeEventListener('pagehide', left)
  }
}

export const persistHistory = Effect.fn('History.persist')(function* (input: PersistHistoryInput) {
  const scope = yield* Effect.scope
  const machine = {state: startHistoryPersist().state}
  const run = (effect: HistoryPersistEffect, dispatch: (event: HistoryPersistEvent) => void): void => {
    if (effect.type === 'restore') return input.restore(effect.stack)
    if (effect.type === 'settled') return input.settled()
    if (effect.type === 'log')
      return log.warn({
        action: 'persistence',
        message: 'the widget history did not reach the engine',
        error: effect.error,
      })
    if (effect.type === 'read')
      return void Effect.runFork(readEvent(input.adapter).pipe(Effect.map(dispatch), Effect.forkIn(scope)))
    Effect.runFork(writeEvent(input.adapter, effect.stack).pipe(Effect.map(dispatch)))
  }
  const dispatch = (event: HistoryPersistEvent): void => {
    const next = transitionHistoryPersist(machine.state, event)
    machine.state = next.state
    for (const effect of next.effects) run(effect, dispatch)
  }
  const stops = [
    input.changes((change) => dispatch({type: 'changed', ...change})),
    input.trust((trusted) => dispatch({type: trusted ? 'trusted' : 'untrusted'})),
    watchLeaving(() => dispatch({type: 'left'})),
  ]
  yield* Scope.addFinalizer(
    scope,
    Effect.sync(() => {
      for (const stop of stops) stop()
      dispatch({type: 'disposed'})
    }),
  )
})
