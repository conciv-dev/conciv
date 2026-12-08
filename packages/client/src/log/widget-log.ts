import {printWidgetEvent, startPageLog, startWidgetLogger} from '@conciv/errors'
import {log, type DrainContext} from 'evlog'
import {createDrainPipeline} from 'evlog/pipeline'
import type {LogLevel} from '@conciv/types/config-types'
import type {EngineClient} from '../connection/rpc-client.js'

const BATCH_SIZE = 25

const BATCH_INTERVAL_MS = 2000

const WRITE_TIMEOUT_MS = 5000

function readEvents(batch: readonly DrainContext[]) {
  return batch.map(({event}) => {
    const {level, timestamp, service, ...fields} = event
    return {level, timestamp, service, fields}
  })
}

export type WidgetLogOptions = {
  readonly batchIntervalMs?: number | undefined
  readonly pageLevel?: LogLevel | undefined
  readonly pageRedact?: boolean | undefined
}

export function startWidgetLog(rpc: EngineClient, signal: AbortSignal, options: WidgetLogOptions = {}): void {
  const drain = createDrainPipeline<DrainContext>({
    batch: {size: BATCH_SIZE, intervalMs: options.batchIntervalMs ?? BATCH_INTERVAL_MS},
    retry: {maxAttempts: 1},
    maxBufferSize: 200,
    onDropped: (dropped) => dropped.forEach(printWidgetEvent),
  })(async (batch) => {
    await rpc.logs.write(
      {events: readEvents(batch)},
      {signal: AbortSignal.any([signal, AbortSignal.timeout(WRITE_TIMEOUT_MS)])},
    )
  })
  startPageLog(options.pageLevel ?? 'error', options.pageRedact ?? false, drain)
  rpc.logs
    .level(undefined, {signal})
    .then(async (levels) => {
      for await (const current of levels) {
        startWidgetLogger(current.level, current.redact, drain)
        log.debug({action: 'widget log level', message: 'the widget log level is in force', level: current.level})
      }
    })
    .catch((error: unknown) => {
      if (!signal.aborted) log.warn({action: 'widget log level', message: 'following the log settings stopped', error})
    })
}
