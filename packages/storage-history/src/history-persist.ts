import {delay, noop} from 'es-toolkit'
import type {Log} from 'evlog'
import type {HistoryAdapter} from './adapter.js'
import {commandsBetween, replay, snapshotCommands} from './history-log.js'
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
  readonly trust: Watch<'trusted' | 'checking' | 'untrusted'>
  readonly log: Log
  readonly signal: AbortSignal
}

function writeBatch(stack: Stack, base: Stack | undefined) {
  return base === undefined
    ? {commands: snapshotCommands(stack), truncate: true}
    : {commands: commandsBetween(base, stack), truncate: false}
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

export function persistHistory(input: PersistHistoryInput): void {
  const machine = {state: startHistoryPersist().state}
  const run = (effect: HistoryPersistEffect, dispatch: (event: HistoryPersistEvent) => void): void => {
    if (effect.type === 'restore') return input.restore(effect.stack)
    if (effect.type === 'settled') return input.settled()
    if (effect.type === 'log')
      return input.log.warn({
        message: 'the widget history did not reach the engine',
        action: 'persistence',
        error: effect.error,
      })
    if (effect.type === 'read')
      return void delay(0, {signal: input.signal}).then(
        () =>
          input.adapter.read(input.signal).then(
            (commands) => input.signal.aborted || dispatch({type: 'read-done', stack: replay(commands)}),
            (error: unknown) => input.signal.aborted || dispatch({type: 'read-failed', error}),
          ),
        noop,
      )
    void delay(0).then(() =>
      input.adapter.append(writeBatch(effect.stack, effect.base)).then(
        (outcome) => dispatch({type: 'write-done', outcome}),
        (error: unknown) => dispatch({type: 'write-failed', error}),
      ),
    )
  }
  const dispatch = (event: HistoryPersistEvent): void => {
    const next = transitionHistoryPersist(machine.state, event)
    machine.state = next.state
    for (const effect of next.effects) run(effect, dispatch)
  }
  const stops = [
    input.changes((change) => dispatch({type: 'changed', ...change})),
    input.trust((trust) => dispatch({type: trust})),
    watchLeaving(() => dispatch({type: 'left'})),
  ]
  input.signal.addEventListener(
    'abort',
    () => {
      for (const stop of stops) stop()
      dispatch({type: 'disposed'})
    },
    {once: true},
  )
}
