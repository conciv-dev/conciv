import {startLogger} from '@conciv/errors'
import {log, type DrainContext} from 'evlog'
import {createDrainPipeline} from 'evlog/pipeline'
import type {LogLevel} from '@conciv/types/config-types'
import type {EngineClient} from '../connection/rpc-client.js'

const BATCH_SIZE = 25

const BATCH_INTERVAL_MS = 2000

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
  })(async (batch) => {
    if (!signal.aborted) await rpc.logs.write({events: readEvents(batch)}, {signal})
  })
  const followEngine = (level: LogLevel, redact: boolean): void =>
    startLogger(level, {env: {service: 'conciv-widget'}, redact, pretty: false, silent: true, drain})
  const applyPage = (): void =>
    startLogger(options.pageLevel ?? 'error', {
      env: {service: 'conciv-widget'},
      redact: options.pageRedact ?? false,
      drain,
    })
  applyPage()
  signal.addEventListener('abort', applyPage, {once: true})
  rpc.logs
    .level(undefined, {signal})
    .then(async (levels) => {
      for await (const current of levels) {
        followEngine(current.level, current.redact)
        log.debug({action: 'widget log level', message: 'the widget log level is in force', level: current.level})
      }
    })
    .then(
      () => {
        if (!signal.aborted) applyPage()
      },
      (error: unknown) => {
        if (signal.aborted) return
        applyPage()
        log.warn({action: 'widget log level', message: 'following the log settings stopped', error})
      },
    )
}
