import type {Log} from 'evlog'
import type {RrwebEvent} from './rpc.js'
import {RecorderFlusherMachine} from './flusher-machine.js'
import {delay} from 'es-toolkit'
import {createDriver} from './driver.js'

export type Flusher = {
  readonly push: (event: RrwebEvent) => void
  readonly setLive: (live: boolean) => void
  readonly requestFlush: () => void
  readonly flushNow: () => Promise<void>
  readonly dispose: () => void
}

type SendCommand = Extract<RecorderFlusherMachine.FlusherEffect, {readonly type: 'send'}>

const LIVE_CADENCE_MS = 200
const IDLE_CADENCE_MS = 5000
const FLUSH_RETRIES = 3
const FLUSH_RETRY_BASE_MS = 1000

function isSettled(state: RecorderFlusherMachine.FlusherState): boolean {
  return state.status === 'waiting' || state.status === 'disposed'
}

export function makeFlusher(options: {
  readonly send: (events: readonly RrwebEvent[]) => Promise<void>
  readonly log: Log
}): Flusher {
  let arming: ReturnType<typeof setTimeout> | undefined

  const stillDraining = (attempt: number): boolean => {
    const current = driver.current()
    return current.status === 'draining' && current.attempt === attempt
  }

  const send = async (command: SendCommand, retry = 0): Promise<void> => {
    try {
      await options.send(command.events)
    } catch (error) {
      options.log.warn({message: 'recorder: a flush failed', action: 'recorder', error})
      if (retry === FLUSH_RETRIES || !stillDraining(command.attempt))
        return driver.dispatch({type: 'chunk.failed', attempt: command.attempt})
      await delay(FLUSH_RETRY_BASE_MS * 2 ** retry)
      return send(command, retry + 1)
    }
    driver.dispatch({type: 'chunk.sent', attempt: command.attempt})
  }

  const arm = (live: boolean): void => {
    clearTimeout(arming)
    arming = setTimeout(() => driver.dispatch({type: 'drain.requested'}), live ? LIVE_CADENCE_MS : IDLE_CADENCE_MS)
  }

  const driver = createDriver({
    initial: RecorderFlusherMachine.initialFlusher,
    transition: RecorderFlusherMachine.transitionFlusher,
    run: (command: RecorderFlusherMachine.FlusherEffect) => {
      if (command.type === 'arm') arm(command.live)
      else if (command.type === 'cancel-arm') clearTimeout(arming)
      else if (command.type === 'send') void send(command)
    },
  })

  const settled = (): Promise<void> =>
    new Promise((resolve) => {
      if (isSettled(driver.current())) return resolve()
      const stop = driver.subscribe((state) => {
        if (!isSettled(state)) return
        stop()
        resolve()
      })
    })

  arm(false)

  return {
    push: (event) => driver.dispatch({type: 'pushed', event}),
    setLive: (live) => driver.dispatch({type: 'live.changed', live}),
    requestFlush: () => driver.dispatch({type: 'drain.requested'}),
    flushNow: () => {
      driver.dispatch({type: 'drain.requested'})
      return settled()
    },
    dispose: () => driver.dispatch({type: 'disposed'}),
  }
}
