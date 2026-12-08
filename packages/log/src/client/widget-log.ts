import type {DrainContext} from 'evlog'
import {createDrainPipeline} from 'evlog/pipeline'
import type {LogsWriteInput} from '@conciv/protocol'
import type {LogLevel} from '@conciv/types/config-types'
import {printWidgetEvent, startPageLog} from './page-log.js'

const BATCH_SIZE = 25

const BATCH_INTERVAL_MS = 2000

const MAX_ATTEMPTS = 2

const WRITE_TIMEOUT_MS = 5000

function readEvents(batch: readonly DrainContext[]) {
  return batch.map(({event}) => {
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
  readonly batchIntervalMs?: number | undefined
  readonly pageLevel?: LogLevel | undefined
  readonly pageRedact?: boolean | undefined
}

export function startWidgetLog(rpc: WidgetLogWriter, signal: AbortSignal, options: WidgetLogOptions = {}): void {
  const drain = createDrainPipeline<DrainContext>({
    batch: {size: BATCH_SIZE, intervalMs: options.batchIntervalMs ?? BATCH_INTERVAL_MS},
    retry: {maxAttempts: MAX_ATTEMPTS},
    onDropped: (dropped) => dropped.forEach(printWidgetEvent),
  })(async (batch) => {
    await rpc.logs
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
  startPageLog(options.pageLevel ?? 'error', options.pageRedact ?? false, (context) =>
    signal.aborted ? printWidgetEvent(context) : drain(context),
  )
}
