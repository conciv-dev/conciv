import {onCleanup, untrack, type Accessor} from 'solid-js'
import {makeTimer} from '@solid-primitives/timer'
import type {BaseContext} from '@conciv/frontend-plugin-api'
import type {RrwebEvent} from './rpc.js'
import {RecorderFlusherMachine} from './flusher-machine.js'
import {makeMachineDriver} from './browser-driver.js'

const IDLE_FLUSH_MS = 5000

const LIVE_FLUSH_MS = 200

export type Flusher = {
  readonly state: Accessor<RecorderFlusherMachine.FlusherState>
  readonly push: (event: RrwebEvent) => void
  readonly setLive: (live: boolean) => void
  readonly requestFlush: () => void
  readonly flushNow: () => Promise<void>
}

function isSettled(state: RecorderFlusherMachine.FlusherState): boolean {
  return state.status === 'waiting' || state.status === 'disposed'
}

export function makeFlusher(options: {
  readonly send: (events: readonly RrwebEvent[]) => Promise<void>
  readonly log: BaseContext['log']
}): Flusher {
  const settledWaiters: (() => void)[] = []
  let clearArm: (() => void) | undefined

  const arm = (live: boolean): void => {
    clearArm?.()
    clearArm = makeTimer(
      () => driver.dispatch({type: 'drain.requested'}),
      live ? LIVE_FLUSH_MS : IDLE_FLUSH_MS,
      setTimeout,
    )
  }

  const send = (command: Extract<RecorderFlusherMachine.FlusherEffect, {readonly type: 'send'}>): void => {
    void options.send(command.events).then(
      () => driver.dispatch({type: 'chunk.sent', attempt: command.attempt}),
      (error: unknown) => {
        options.log.warn({message: 'a recorder flush failed', action: 'recorder', error})
        driver.dispatch({type: 'chunk.failed', attempt: command.attempt})
      },
    )
  }

  const settle = (): void => {
    for (const resolve of settledWaiters.splice(0)) resolve()
  }

  const driver = makeMachineDriver({
    initial: RecorderFlusherMachine.initialFlusher,
    transition: RecorderFlusherMachine.transitionFlusher,
    run: (command: RecorderFlusherMachine.FlusherEffect) => {
      if (command.type === 'arm') return arm(command.live)
      if (command.type === 'cancel-arm') return clearArm?.()
      if (command.type === 'send') return send(command)
      settle()
    },
  })

  onCleanup(() => driver.dispatch({type: 'disposed'}))
  arm(false)

  return {
    state: driver.state,
    push: (event) => driver.dispatch({type: 'pushed', event}),
    setLive: (live) => driver.dispatch({type: 'live.changed', live}),
    requestFlush: () => driver.dispatch({type: 'drain.requested'}),
    flushNow: () => {
      driver.dispatch({type: 'drain.requested'})
      if (isSettled(untrack(driver.state))) return Promise.resolve()
      return new Promise<void>((resolve) => void settledWaiters.push(resolve))
    },
  }
}
