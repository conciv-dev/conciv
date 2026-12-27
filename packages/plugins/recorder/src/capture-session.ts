import {onCleanup} from 'solid-js'
import {createEventListener} from '@solid-primitives/event-listener'
import type {BaseContext} from '@conciv/frontend-plugin-api'
import type {RecorderConfig, RecorderControl} from './rpc.js'
import {RecorderCaptureSessionMachine} from './capture-session-machine.js'
import type {Flusher} from './flusher.js'
import {makeMachineDriver} from './browser-driver.js'
import {runVisibilityPause} from './visibility-pause.js'

const WINDOW_FLUSH_CUES: (keyof WindowEventMap)[] = ['error', 'unhandledrejection', 'beforeunload']

export function openCaptureSession(options: {
  readonly config: RecorderConfig
  readonly record: (config: RecorderConfig) => () => void
  readonly takeSnapshot: () => void
  readonly reloadConfig: (signal: AbortSignal) => Promise<RecorderConfig>
  readonly flusher: Flusher
  readonly onControl: (handle: (control: RecorderControl) => void) => () => void
  readonly onFailed: () => void
  readonly log: BaseContext['log']
}): void {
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
      (config) => {
        if (!controller.signal.aborted) driver.dispatch({type: 'config.read', attempt, config})
      },
      (error: unknown) => {
        if (!controller.signal.aborted) driver.dispatch({type: 'config.failed', attempt, error})
      },
    )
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
      if (command.type === 'flush') return options.flusher.requestFlush()
      if (command.type === 'report-failed') {
        options.log.error({message: 'the page capture could not resume', action: 'recorder', error: command.error})
        options.onFailed()
      }
    },
  })

  onCleanup(() => {
    driver.dispatch({type: 'disposed'})
    reading?.abort()
    options.flusher.setLive(false)
    options.flusher.requestFlush()
  })

  options.flusher.setLive(true)
  startRecord(options.config)

  runVisibilityPause({
    pause: () => driver.dispatch({type: 'paused'}),
    resume: () => driver.dispatch({type: 'resumed'}),
  })

  createEventListener(window, WINDOW_FLUSH_CUES, () => options.flusher.requestFlush())
  createEventListener(document, 'visibilitychange', () => options.flusher.requestFlush())
  onCleanup(
    options.onControl((control) => {
      if (control.snapshot) options.takeSnapshot()
      if (control.flush) options.flusher.requestFlush()
    }),
  )
}
