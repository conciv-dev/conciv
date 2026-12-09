import {createLogger, getEnvironment, type WideEvent} from 'evlog'
import {createDrainPipeline} from 'evlog/pipeline'
import type {Layer} from 'effect'
import type {LogsWriteInput} from '@conciv/protocol'
import {evlogLoggerLayer, type EvlogWrite} from '../effect-log.js'
import {plainLog, type PlainLog} from '../plain-api.js'

const BATCH_SIZE = 25

const BATCH_INTERVAL_MS = 2000

const MAX_ATTEMPTS = 2

const WRITE_TIMEOUT_MS = 5000

function readEvents(batch: readonly WideEvent[]) {
  return batch.map((event) => {
    const {level, timestamp, service, ...fields} = event
    return {level, timestamp, service, fields}
  })
}

function undeliverable(cause: unknown): Error & {readonly retryable: false} {
  return Object.assign(new Error('the widget is gone, so its logs are not sent', {cause}), {retryable: false as const})
}

export type WidgetLogWriter = {
  readonly logs: {
    readonly write: (input: LogsWriteInput, options: {readonly signal: AbortSignal}) => Promise<unknown>
  }
}

export type WidgetLogOptions = {
  readonly fallback: EvlogWrite
  readonly batchIntervalMs?: number | undefined
}

export type WidgetLog = {
  readonly log: PlainLog
  readonly layer: Layer.Layer<never>
  readonly drainTo: (rpc: WidgetLogWriter) => void
}

export function startWidgetLog(signal: AbortSignal, {fallback, batchIntervalMs}: WidgetLogOptions): WidgetLog {
  const engine: {rpc: WidgetLogWriter | undefined} = {rpc: undefined}
  const drain = createDrainPipeline<WideEvent>({
    batch: {size: BATCH_SIZE, intervalMs: batchIntervalMs ?? BATCH_INTERVAL_MS},
    retry: {maxAttempts: MAX_ATTEMPTS},
    onDropped: (dropped) => dropped.forEach((event) => fallback(event.level, event)),
  })(async (batch) => {
    if (engine.rpc === undefined) throw new Error('the widget has no engine to send its logs to yet')
    await engine.rpc.logs
      .write({events: readEvents(batch)}, {signal: AbortSignal.any([signal, AbortSignal.timeout(WRITE_TIMEOUT_MS)])})
      .catch((error: unknown) => {
        throw signal.aborted ? undeliverable(error) : error
      })
  })
  const flushWhenHidden = (): void => {
    if (document.visibilityState === 'hidden') void drain.flush()
  }
  document.addEventListener('visibilitychange', flushWhenHidden)
  signal.addEventListener(
    'abort',
    () => {
      document.removeEventListener('visibilitychange', flushWhenHidden)
      void drain.flush()
    },
    {once: true},
  )
  const write: EvlogWrite = (level, fields) => {
    const event: WideEvent = {
      timestamp: new Date().toISOString(),
      level,
      service: 'conciv-widget',
      environment: getEnvironment().environment,
      ...createLogger({...fields}).getContext(),
    }
    if (signal.aborted) fallback(level, event)
    else drain(event)
  }
  return {
    log: plainLog(write),
    layer: evlogLoggerLayer({}, write),
    drainTo: (rpc) => {
      engine.rpc = rpc
    },
  }
}
