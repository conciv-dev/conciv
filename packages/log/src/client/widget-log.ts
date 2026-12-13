import {createLogger, getEnvironment, type DrainContext, type Log, type LogLevel} from 'evlog'
import {log as consoleLog} from 'evlog/client'
import {createDrainPipeline} from 'evlog/pipeline'
import {redactEvent, resolveRedactConfig} from 'evlog/toolkit'
import type {Layer} from 'effect'
import type {LogsWriteInput} from '@conciv/protocol'
import {evlogLoggerLayer} from '../effect-log.js'
import {evlogLog} from '../evlog-log.js'
import {LOG_REDACTION} from '../start-logger.js'

const BATCH_SIZE = 25

const BATCH_INTERVAL_MS = 2000

const MAX_ATTEMPTS = 2

const WRITE_TIMEOUT_MS = 5000

function readEvents(batch: readonly DrainContext[], target: WidgetLogTarget) {
  return batch.map(({event}) => {
    const {level, timestamp, service, ...fields} = event
    return {level, timestamp, service, fields: {...fields, browserTab: target.browserTab, widget: target.widget}}
  })
}

function printWidgetEvent({event}: DrainContext): void {
  consoleLog[event.level](event)
}

function undeliverable(cause: unknown): Error & {readonly retryable: false} {
  return Object.assign(new Error('the widget is gone, so its logs are not sent', {cause}), {retryable: false as const})
}

export type WidgetLogWriter = {
  readonly logs: {
    readonly write: (input: LogsWriteInput, options: {readonly signal: AbortSignal}) => Promise<unknown>
  }
}

export type WidgetLogTarget = {
  readonly rpc: WidgetLogWriter
  readonly browserTab: string
  readonly widget: string
}

export type WidgetLogOptions = {
  readonly batchIntervalMs?: number | undefined
  readonly redact?: boolean | undefined
}

export type WidgetLog = {
  readonly log: Log
  readonly layer: Layer.Layer<never>
}

export function startWidgetLog(
  signal: AbortSignal,
  options: WidgetLogOptions = {},
): WidgetLog & {readonly sendTo: (target: WidgetLogTarget) => void} {
  const destination = Promise.withResolvers<WidgetLogTarget | undefined>()
  signal.addEventListener('abort', () => destination.resolve(undefined), {once: true})
  const drain = createDrainPipeline<DrainContext>({
    batch: {size: BATCH_SIZE, intervalMs: options.batchIntervalMs ?? BATCH_INTERVAL_MS},
    retry: {maxAttempts: MAX_ATTEMPTS},
    onDropped: (dropped) => dropped.forEach(printWidgetEvent),
  })(async (batch) => {
    const target = await destination.promise
    if (target === undefined) throw undeliverable(signal.reason)
    await target.rpc.logs
      .write(
        {events: readEvents(batch, target)},
        {signal: AbortSignal.any([signal, AbortSignal.timeout(WRITE_TIMEOUT_MS)])},
      )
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
  const masking = options.redact ? resolveRedactConfig(LOG_REDACTION) : undefined
  const write = (level: LogLevel, fields: Readonly<Record<string, unknown>>): void => {
    const context = createLogger({...fields}).getContext()
    const built: DrainContext = {
      event: {
        timestamp: new Date().toISOString(),
        level,
        service: 'conciv-widget',
        environment: getEnvironment().environment,
        ...(masking === undefined ? context : redactEvent(context, masking)),
      },
    }
    if (signal.aborted) printWidgetEvent(built)
    else drain(built)
  }
  return {
    log: evlogLog(write),
    layer: evlogLoggerLayer({}, write),
    sendTo: (target) => destination.resolve(target),
  }
}
