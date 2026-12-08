import {startLogger} from '@conciv/errors'
import {log, type DrainContext} from 'evlog'
import {createDrainPipeline} from 'evlog/pipeline'
import type {LogLevel} from '@conciv/types/config-types'
import type {EngineConnection} from '../connection/engine-connection.js'
import type {EngineClient} from '../connection/rpc-client.js'

const BATCH_SIZE = 25

const BATCH_INTERVAL_MS = 2000

function readEvents(batch: readonly DrainContext[]) {
  return batch.map(({event}) => {
    const {level, timestamp, service, ...fields} = event
    return {level, timestamp, service, fields}
  })
}

function followEngine(level: LogLevel, redact: boolean, drain: (context: DrainContext) => void): void {
  startLogger(level, {env: {service: 'conciv-widget'}, redact, pretty: false, silent: true, drain})
}

function followLevels(rpc: EngineClient, drain: (context: DrainContext) => void, signal: AbortSignal): Promise<void> {
  return rpc.logs.level(undefined, {signal}).then(async (levels) => {
    for await (const current of levels) {
      followEngine(current.level, current.redact, drain)
      log.debug({action: 'widget log level', message: 'the widget log level is in force', level: current.level})
    }
  })
}

export type WidgetLogOptions = {
  readonly batchIntervalMs?: number | undefined
  readonly pageLevel?: LogLevel | undefined
  readonly pageRedact?: boolean | undefined
}

export function startWidgetLog(
  rpc: EngineClient,
  connection: EngineConnection | undefined,
  signal: AbortSignal,
  options: WidgetLogOptions = {},
): void {
  const drain = createDrainPipeline<DrainContext>({
    batch: {size: BATCH_SIZE, intervalMs: options.batchIntervalMs ?? BATCH_INTERVAL_MS},
    retry: {maxAttempts: 1},
    maxBufferSize: 200,
    onDropped: () => {},
  })(async (batch) => {
    if (!signal.aborted) await rpc.logs.write({events: readEvents(batch)}, {signal})
  })
  const applyPage = (): void =>
    startLogger(options.pageLevel ?? 'error', {
      env: {service: 'conciv-widget'},
      redact: options.pageRedact ?? false,
      drain,
    })
  const live: {following: AbortController | undefined} = {following: undefined}
  const stopFollowing = (): void => {
    live.following?.abort()
    live.following = undefined
    applyPage()
  }
  const follow = (): void => {
    if (live.following !== undefined || signal.aborted) return
    const following = new AbortController()
    live.following = following
    followLevels(rpc, drain, AbortSignal.any([signal, following.signal]))
      .catch((error: unknown) => {
        if (following.signal.aborted || signal.aborted) return
        applyPage()
        log.warn({action: 'widget log level', message: 'following the log settings stopped', error})
      })
      .finally(() => {
        if (live.following !== following) return
        live.following = undefined
        if (!signal.aborted) applyPage()
      })
  }
  applyPage()
  follow()
  const unsubscribe = connection?.subscribeReachability((reachable) => (reachable ? follow() : stopFollowing()))
  signal.addEventListener(
    'abort',
    () => {
      unsubscribe?.()
      stopFollowing()
    },
    {once: true},
  )
}
