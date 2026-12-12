import type {Log} from 'evlog'
import type {RecorderConfig, RecorderControl} from './rpc.js'
import {RecorderCaptureSessionMachine} from './capture-session-machine.js'
import type {Flusher} from './flusher.js'
import {createDriver} from './driver.js'
import {runVisibilityPause} from './visibility-pause.js'

const FLUSH_CUES: readonly [Window | Document, string][] = [
  [window, 'error'],
  [window, 'unhandledrejection'],
  [window, 'beforeunload'],
  [document, 'visibilitychange'],
]

export function openCaptureSession(options: {
  readonly config: RecorderConfig
  readonly record: (config: RecorderConfig) => () => void
  readonly takeSnapshot: () => void
  readonly reloadConfig: (signal: AbortSignal) => Promise<RecorderConfig>
  readonly flusher: Flusher
  readonly onControl: (listener: (control: RecorderControl) => void, signal: AbortSignal) => void
  readonly onFailed: () => void
  readonly log: Log
  readonly signal: AbortSignal
}): void {
  let stopRecord: (() => void) | undefined
  const startRecord = (config: RecorderConfig): void => {
    stopRecord?.()
    stopRecord = options.record(config)
  }

  const driver = createDriver({
    initial: RecorderCaptureSessionMachine.initialCaptureSession,
    transition: RecorderCaptureSessionMachine.transitionCaptureSession,
    run: (command: RecorderCaptureSessionMachine.CaptureSessionEffect) => {
      if (command.type === 'stop-record') {
        stopRecord?.()
        stopRecord = undefined
      } else if (command.type === 'start-record') startRecord(command.config)
      else if (command.type === 'read-config')
        options.reloadConfig(options.signal).then(
          (config) => driver.dispatch({type: 'config.read', attempt: command.attempt, config}),
          (error: unknown) => driver.dispatch({type: 'config.failed', attempt: command.attempt, error}),
        )
      else if (command.type === 'flush') options.flusher.requestFlush()
      else if (command.type === 'report-failed') {
        options.log.error({
          message: 'recorder: the page capture could not resume',
          action: 'recorder',
          error: command.error,
        })
        options.onFailed()
      }
    },
  })

  options.flusher.setLive(true)
  startRecord(options.config)
  runVisibilityPause({
    pause: () => driver.dispatch({type: 'paused'}),
    resume: () => driver.dispatch({type: 'resumed'}),
    signal: options.signal,
  })
  for (const [target, type] of FLUSH_CUES)
    target.addEventListener(type, options.flusher.requestFlush, {signal: options.signal})
  options.onControl((control) => {
    if (control.snapshot) options.takeSnapshot()
    if (control.flush) options.flusher.requestFlush()
  }, options.signal)
  options.signal.addEventListener(
    'abort',
    () => {
      driver.dispatch({type: 'disposed'})
      options.flusher.setLive(false)
      options.flusher.requestFlush()
    },
    {once: true},
  )
}
