import {createMemo, createRoot, onCleanup, type Accessor} from 'solid-js'
import {createKeyed, type BaseContext} from '@conciv/frontend-plugin-api'
import type {RecorderControl} from './rpc.js'
import {RecorderBootMachine} from './boot-machine.js'
import {makeMachineDriver} from './browser-driver.js'

export function runBoot<Prepared>(options: {
  readonly connected: Accessor<boolean>
  readonly readLive: (signal: AbortSignal) => Promise<boolean>
  readonly onControl: (handle: (control: RecorderControl) => void) => () => void
  readonly selector: Accessor<string | undefined>
  readonly prepare: (selector: string, signal: AbortSignal) => Promise<Prepared>
  readonly open: (prepared: Prepared, onFailed: () => void) => void
  readonly log: BaseContext['log']
}): Accessor<RecorderBootMachine.BootState> {
  let preparing: AbortController | undefined
  let endSession: (() => void) | undefined

  const prepare = (command: Extract<RecorderBootMachine.BootEffect<Prepared>, {readonly type: 'prepare'}>): void => {
    preparing?.abort()
    const controller = new AbortController()
    preparing = controller
    void options.prepare(command.selector, controller.signal).then(
      (prepared) => {
        if (!controller.signal.aborted) driver.dispatch({type: 'prepared', attempt: command.attempt, prepared})
      },
      (error: unknown) => {
        if (!controller.signal.aborted) driver.dispatch({type: 'start.failed', attempt: command.attempt, error})
      },
    )
  }

  const finishSession = (): void => {
    endSession?.()
    endSession = undefined
  }

  const openSession = (
    command: Extract<RecorderBootMachine.BootEffect<Prepared>, {readonly type: 'open-session'}>,
  ): void => {
    finishSession()
    endSession = createRoot((dispose) => {
      options.open(command.prepared, () => driver.dispatch({type: 'session.failed', attempt: command.attempt}))
      return dispose
    })
  }

  const driver = makeMachineDriver({
    initial: RecorderBootMachine.initialBoot,
    transition: (state: RecorderBootMachine.BootState, event: RecorderBootMachine.BootEvent<Prepared>) =>
      RecorderBootMachine.transitionBoot(state, event),
    run: (command: RecorderBootMachine.BootEffect<Prepared>) => {
      if (command.type === 'prepare') return prepare(command)
      if (command.type === 'open-session') return openSession(command)
      if (command.type === 'finish-session') return finishSession()
      options.log.error({message: 'the page capture could not start', action: 'recorder', error: command.error})
    },
  })

  onCleanup(() => {
    driver.dispatch({type: 'disposed'})
    preparing?.abort()
  })

  createKeyed(options.connected, () => {
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    void options.readLive(controller.signal).then(
      (live) => {
        if (!controller.signal.aborted) driver.dispatch({type: 'live.read', live})
      },
      (error: unknown) => {
        if (controller.signal.aborted) return
        options.log.error({message: 'the recorder state could not be read', action: 'recorder', error})
      },
    )
  })

  onCleanup(
    options.onControl((control) => {
      if (control.live !== undefined) driver.dispatch({type: 'live.read', live: control.live})
    }),
  )

  const wanted = createMemo(() => (driver.state().live ? options.selector() : undefined))

  createKeyed(wanted, (selector) => driver.dispatch({type: 'selector.set', selector}), {
    otherwise: () => driver.dispatch({type: 'selector.cleared'}),
  })

  return driver.state
}
