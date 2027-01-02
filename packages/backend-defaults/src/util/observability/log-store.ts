import {z} from 'zod'
import {omit} from 'es-toolkit'
import {Log} from '@internal/log/effect'
import * as Logs from '@internal/logs-query/logs'
import type {logEvents} from '../../db/schema.js'
import {insertRows, logRows} from './log-query.js'
import {type DrainContext, EvlogError} from 'evlog'
import type {ConcivDb} from '../../db/connection.js'
import {causeFrom, engineErrors} from '@conciv/errors'
import * as LogRows from '@internal/logs-query/log-rows'
import type {Retention} from '@conciv/types/config-types'
import {type StoredLogEvent, toLogEvent} from '@internal/logs-query/rows'
import {createDrainBatches, jsonText, type LogSettings} from '@internal/log/server'
import {Clock, Context, Deferred, Effect, Layer, PubSub, Ref, Result, Schedule, type Scope, Stream} from 'effect'
import type {
  LogEvent,
  LogsAttributes,
  LogsAttributesOutput,
  LogsCleanupOutput,
  LogsQuery,
  LogsQueryOutput,
} from '@conciv/protocol'

export interface Interface {
  readonly drain: (context: DrainContext) => void
  readonly flush: Effect.Effect<void, EvlogError>
  readonly bind: (db: ConcivDb) => Effect.Effect<void, never, Scope.Scope>
  readonly query: (input: LogsQuery) => Effect.Effect<Omit<LogsQueryOutput, 'level'>, EvlogError>
  readonly attributes: (input: LogsAttributes) => Effect.Effect<LogsAttributesOutput, EvlogError>
  readonly tail: Stream.Stream<LogEvent>
  readonly cleanup: Effect.Effect<LogsCleanupOutput>
  readonly dropped: Effect.Effect<number>
}

export const Service = Context.Service<Interface>('@conciv/LogStore')

export function queryStored(store: Interface, settings: LogSettings.Interface, input: LogsQuery) {
  return store.query(input).pipe(Effect.map((found) => ({level: settings.read().level, ...found})))
}

const ALWAYS_COLUMNS: readonly string[] = ['timestamp', 'level', 'service', 'environment']

const SerializedErrorSchema = z.looseObject({name: z.string(), message: z.string(), stack: z.string().optional()})

type SerializedError = z.infer<typeof SerializedErrorSchema>

function text(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

function errorText(value: unknown, serialized: SerializedError | undefined): string | null {
  if (typeof value === 'string') return text(value)
  if (serialized === undefined) return null
  return `${serialized.name}: ${serialized.message}${serialized.stack ? `\n${serialized.stack}` : ''}`
}

function parseDurationMs(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value !== 'string') return null
  const [, ms] = /^([\d.]+)\s*ms$/.exec(value) ?? []
  if (ms !== undefined) return Math.round(Number.parseFloat(ms))
  const [, seconds] = /^([\d.]+)\s*s$/.exec(value) ?? []
  return seconds === undefined ? null : Math.round(Number.parseFloat(seconds) * 1000)
}

function readColumns(event: DrainContext['event'], serialized: SerializedError | undefined) {
  const status = event['status']
  return {
    message: text(event['message']),
    method: text(event['method']),
    path: text(event['path']),
    status: typeof status === 'number' && Number.isSafeInteger(status) ? status : null,
    durationMs: parseDurationMs(event['durationMs']),
    duration: parseDurationMs(event['duration']),
    requestId: text(event['requestId']),
    source: text(event['source']),
    sessionId: text(event['sessionId']),
    error: errorText(event['error'], serialized),
  }
}

export function extractRow(context: DrainContext): typeof logEvents.$inferSelect {
  const {event} = context
  const serialized = SerializedErrorSchema.safeParse(event['error']).data
  const columns = readColumns(event, serialized)
  const filled = new Set(
    Object.entries(columns)
      .filter(([, value]) => value !== null)
      .map(([key]) => key),
  )
  const details = serialized === undefined ? {} : omit(serialized, ['name', 'message', 'stack'])
  const data = {
    ...Object.fromEntries(
      Object.entries(event).filter(
        ([key, value]) => !ALWAYS_COLUMNS.includes(key) && !filled.has(key) && value !== undefined,
      ),
    ),
    ...(Object.keys(details).length > 0 ? {error: details} : {}),
  }
  return {
    id: crypto.randomUUID(),
    timestamp: event.timestamp,
    level: event.level,
    service: event.service,
    environment: event.environment,
    message: columns.message,
    method: columns.method,
    path: columns.path,
    status: columns.status,
    durationMs: columns.durationMs ?? columns.duration,
    requestId: columns.requestId,
    source: columns.source,
    sessionId: columns.sessionId,
    error: columns.error,
    data: Object.keys(data).length > 0 ? jsonText(data) : null,
    createdAt: new Date().toISOString(),
  }
}

const SQLITE_BUSY = 5

const BusyError = z.union([
  z.object({errcode: z.literal(SQLITE_BUSY)}),
  z.object({code: z.literal('SQLITE_BUSY')}),
  z.object({message: z.string().regex(/SQLITE_BUSY|database is locked/)}),
])

const Caused = z.object({cause: z.unknown()})

function isBusy(error: unknown, depth = 0): boolean {
  if (BusyError.safeParse(error).success) return true
  const caused = Caused.safeParse(error)
  return caused.success && depth < 8 && isBusy(caused.data.cause, depth + 1)
}

const FLUSH_WAIT = '2 seconds'

export function layer(retention: Retention) {
  return Layer.effect(
    Service,
    Effect.gen(function* () {
      const ready = yield* Deferred.make<ConcivDb>()
      const inserted = yield* Effect.acquireRelease(PubSub.unbounded<StoredLogEvent>(), PubSub.shutdown)
      const dropped = yield* Ref.make(0)
      const services = yield* Effect.context<never>()
      const run = Effect.runPromiseWith(services)

      const save = (db: ConcivDb, rows: readonly StoredLogEvent[]) =>
        Effect.gen(function* () {
          const written = yield* insertRows(db, rows).pipe(
            Effect.retry({schedule: Schedule.exponential('500 millis'), times: 2, while: (error) => isBusy(error)}),
            Effect.result,
          )
          if (Result.isFailure(written)) return yield* Ref.update(dropped, (count) => count + rows.length)
          yield* PubSub.publishAll(inserted, rows)
        })

      const store = (batch: DrainContext[]) =>
        Effect.gen(function* () {
          if (batch.length === 0) return
          const db = yield* Deferred.await(ready)
          yield* save(db, batch.map(extractRow))
        })

      const batches = createDrainBatches<DrainContext>({
        onDropped: (events) => void run(Ref.update(dropped, (count) => count + events.length)),
      })((batch) => run(store(batch).pipe(Effect.withTracerEnabled(false))))

      const flush = Effect.tryPromise({
        try: () => batches.flush(),
        catch: (cause: unknown) =>
          EvlogError.isEvlogError(cause) && cause.code ? cause : engineErrors.LOG_FLUSH_FAILED(causeFrom(cause)),
      })
      const bind = (db: ConcivDb) =>
        Effect.gen(function* () {
          if (!(yield* Deferred.succeed(ready, db))) return
          yield* Effect.addFinalizer(() =>
            flush.pipe(
              Effect.interruptible,
              Effect.timeoutOption(FLUSH_WAIT),
              Effect.catch((cause) => Log.error('The final log batch could not be stored.', {cause})),
            ),
          )
        }).pipe(Effect.uninterruptible)

      const rows = Deferred.await(ready).pipe(
        Effect.map((db) => LogRows.Service.of({...logRows(db), insert: (written) => save(db, written)})),
      )

      const flushed = rows.pipe(Effect.tap(flush.pipe(Effect.withSpan('core.logs.flush'))))

      const cleanup = Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis
        const cutoff = new Date(now - retention.totalMs).toISOString()
        const deleted = yield* Logs.deleteBefore(cutoff).pipe(Effect.provideServiceEffect(LogRows.Service, rows))
        yield* Log.debug('[logs] cleanup deleted the logs older than the retention', {
          retentionMinutes: retention.totalMinutes,
          cutoff,
          deleted,
        })
        return {result: 'success', deleted} satisfies LogsCleanupOutput
      }).pipe(
        Effect.catchDefect((error) =>
          Log.warn('[logs] the cleanup of the stored logs failed', {cause: error}).pipe(
            Effect.as({result: 'error', deleted: 0} satisfies LogsCleanupOutput),
          ),
        ),
        Effect.withSpan('core.logs.cleanup'),
      )

      return Service.of({
        drain: batches,
        flush: Effect.asVoid(flushed),
        bind,
        query: (input) => Logs.query(input).pipe(Effect.provideServiceEffect(LogRows.Service, flushed)),
        attributes: (input) => Logs.attributes(input).pipe(Effect.provideServiceEffect(LogRows.Service, flushed)),
        tail: Stream.fromPubSub(inserted).pipe(Stream.map(toLogEvent)),
        cleanup,
        dropped: Ref.get(dropped),
      })
    }),
  )
}
