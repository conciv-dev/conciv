import {onCleanup} from 'solid-js'
import type {Flusher} from './flusher.js'
import type {RecorderConfig} from './rpc.js'
import {makeMachineDriver} from './browser-driver.js'
import {runVisibilityPause} from './visibility-pause.js'
import type {BaseContext} from '@conciv/frontend-plugin-api'
import {createEventListener} from '@solid-primitives/event-listener'
import {RecorderCaptureSessionMachine} from './capture-session-machine.js'

const WINDOW_FLUSH_CUES: (keyof WindowEventMap)[] = ['error', 'unhandledrejection', 'beforeunload']

export type CaptureSession = {readonly requestSnapshot: () => void}

export function openCaptureSession(options: {
  readonly config: RecorderConfig
  readonly record: (config: RecorderConfig) => () => void
  readonly snapshot: () => void
  readonly reloadConfig: (signal: AbortSignal) => Promise<RecorderConfig>
  readonly flusher: Flusher
  readonly onFailed: () => void
  readonly log: BaseContext['log']
}): CaptureSession {
  let stop: (() => void) | undefined
  let reading: AbortController | undefined

  const startRecord = (config: RecorderConfig): void => {
    stop?.()
    stop = options.record(config)
  }

  const readConfig = (attempt: number): void => {
    reading?.abort()
    const controller = new AbortController()
    reading = controller
    void options.reloadConfig(controller.signal).then(
      (config) => driver.dispatch({type: 'config.read', attempt, config}),
      (error: unknown) => driver.dispatch({type: 'config.failed', attempt, error}),
    )
  }

  const detach = (): void => {
    reading?.abort()
    reading = undefined
    options.flusher.setLive(false)
    options.flusher.requestFlush()
  }

  const driver = makeMachineDriver({
    initial: RecorderCaptureSessionMachine.initialCaptureSession,
    transition: RecorderCaptureSessionMachine.transitionCaptureSession,
    run: (command: RecorderCaptureSessionMachine.CaptureSessionEffect) => {
      if (command.type === 'stop-record') {
        stop?.()
        stop = undefined
        return
      }
      if (command.type === 'start-record') return startRecord(command.config)
      if (command.type === 'read-config') return readConfig(command.attempt)
      if (command.type === 'snapshot') return options.snapshot()
      if (command.type === 'report-missed-snapshot')
        return options.log.warn({
          message: 'the recorder was asked for a page snapshot while its capture was not recording, so none was taken',
          action: 'recorder',
        })
      if (command.type === 'flush') return options.flusher.requestFlush()
      if (command.type === 'detach') return detach()
      options.log.error({message: 'the page capture could not resume', action: 'recorder', error: command.error})
      options.onFailed()
    },
  })

  onCleanup(() => driver.dispatch({type: 'disposed'}))

  options.flusher.setLive(true)
  startRecord(options.config)

  runVisibilityPause({
    pause: () => driver.dispatch({type: 'paused'}),
    resume: () => driver.dispatch({type: 'resumed'}),
  })

  createEventListener(window, WINDOW_FLUSH_CUES, () => options.flusher.requestFlush())
  createEventListener(document, 'visibilitychange', () => options.flusher.requestFlush())

  return {requestSnapshot: () => driver.dispatch({type: 'snapshot.requested'})}
}
