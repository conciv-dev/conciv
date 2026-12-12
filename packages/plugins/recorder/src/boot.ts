import {from, onCleanup, type Accessor} from 'solid-js'
import type {Log} from 'evlog'
import {createKeyed} from '@conciv/frontend-plugin-api'
import type {RecorderControl} from './rpc.js'
import {RecorderBootMachine} from './boot-machine.js'
import {createDriver} from './driver.js'

export function runBoot<Prepared>(options: {
  readonly connected: Accessor<boolean>
  readonly readLive: (signal: AbortSignal) => Promise<boolean>
  readonly onControl: (listener: (control: RecorderControl) => void, signal: AbortSignal) => void
  readonly selector: Accessor<string | undefined>
  readonly prepare: (selector: string, signal: AbortSignal) => Promise<Prepared>
  readonly open: (prepared: Prepared, onFailed: () => void, signal: AbortSignal) => void
  readonly log: Log
}): Accessor<RecorderBootMachine.BootState> {
  const lifetime = new AbortController()
  let session: AbortController | undefined
  const driver = createDriver({
    initial: RecorderBootMachine.initialBoot,
    transition: (state: RecorderBootMachine.BootState, event: RecorderBootMachine.BootEvent<Prepared>) =>
      RecorderBootMachine.transitionBoot(state, event),
    run: (command: RecorderBootMachine.BootEffect<Prepared>) => {
      if (command.type === 'prepare')
        options.prepare(command.selector, lifetime.signal).then(
          (prepared) => driver.dispatch({type: 'prepared', attempt: command.attempt, prepared}),
          (error: unknown) => driver.dispatch({type: 'start.failed', attempt: command.attempt, error}),
        )
      else if (command.type === 'open-session') {
        session?.abort()
        session = new AbortController()
        const failed = (): void => driver.dispatch({type: 'session.failed', attempt: command.attempt})
        options.open(command.prepared, failed, session.signal)
      } else if (command.type === 'finish-session') session?.abort()
      else
        options.log.error({
          message: 'recorder: the page capture could not start',
          action: 'recorder',
          error: command.error,
        })
    },
  })
  onCleanup(() => {
    driver.dispatch({type: 'disposed'})
    lifetime.abort()
  })

  createKeyed(options.connected, () => {
    const reading = new AbortController()
    onCleanup(() => reading.abort())
    options.readLive(reading.signal).then(
      (live) => {
        if (!reading.signal.aborted) driver.dispatch({type: 'live.read', live})
      },
      (error: unknown) => {
        if (!reading.signal.aborted)
          options.log.error({message: 'recorder: the recorder state could not be read', action: 'recorder', error})
      },
    )
  })
  options.onControl((control) => {
    if (control.live !== undefined) driver.dispatch({type: 'live.read', live: control.live})
  }, lifetime.signal)

  const state = from(driver, driver.current())
  createKeyed(
    () => (state().live ? options.selector() : undefined),
    (selector) => driver.dispatch({type: 'selector.set', selector}),
    {otherwise: () => driver.dispatch({type: 'selector.cleared'})},
  )
  return state
}
