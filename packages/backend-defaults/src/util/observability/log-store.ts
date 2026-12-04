import {Clock, Context, Cron, Deferred, Effect, Layer, PubSub, Ref, Result, Schedule, Stream} from 'effect'
import type {DrainContext, EvlogError, WideEvent} from 'evlog'
import {createDrainPipeline} from 'evlog/pipeline'
import {z} from 'zod'
import type {Retention} from '@conciv/types/config-types'
import type {
  ClientLogEvent,
  LogEvent,
  LogsAttributes,
  LogsAttributesOutput,
  LogsCleanupOutput,
  LogsQuery,
  LogsQueryOutput,
} from '@conciv/protocol'
import {toLogEvent, type StoredLogEvent} from '@internal/logs-query/rows'
import * as LogRows from '@internal/logs-query/log-rows'
import * as Logs from '@internal/logs-query/logs'
import type {ConcivDb} from '../../db/connection.js'
import type {logEvents} from '../../db/schema.js'
import type * as LogLevel from './log-level.js'
import {insertRows, logRows} from './log-query.js'

export interface Interface {
  readonly drain: (event: WideEvent) => void
  readonly bind: (db: ConcivDb) => Effect.Effect<void>
  readonly query: (input: LogsQuery) => Effect.Effect<Omit<LogsQueryOutput, 'level'>, EvlogError>
  readonly attributes: (input: LogsAttributes) => Effect.Effect<LogsAttributesOutput, EvlogError>
  readonly write: (events: readonly ClientLogEvent[]) => Effect.Effect<void>
  readonly tail: Stream.Stream<LogEvent>
  readonly cleanup: Effect.Effect<LogsCleanupOutput>
  readonly dropped: Effect.Effect<number>
}

export const Service = Context.Service<Interface>('@conciv/LogStore')

export function queryStored(store: Interface, levels: LogLevel.Interface, input: LogsQuery) {
  return Effect.gen(function* () {
    const {engine} = yield* levels.get
    return {level: engine, ...(yield* store.query(input))}
  })
}

const INDEXED_FIELDS: readonly string[] = [
  'timestamp',
  'level',
  'service',
  'environment',
  'message',
  'method',
  'path',
  'status',
  'durationMs',
  'duration',
  'requestId',
  'source',
  'sessionId',
  'error',
]

function coalesceString(...values: unknown[]): string | null {
  return values.find((value): value is string => typeof value === 'string' && value.length > 0) ?? null
}

function parseDurationMs(event: WideEvent): number | null {
  if (typeof event.durationMs === 'number') return event.durationMs
  if (typeof event.duration === 'number') return event.duration
  if (typeof event.duration !== 'string') return null
  const [, ms] = /^([\d.]+)\s*ms$/.exec(event.duration) ?? []
  if (ms !== undefined) return Math.round(Number.parseFloat(ms))
  const [, seconds] = /^([\d.]+)\s*s$/.exec(event.duration) ?? []
  return seconds === undefined ? null : Math.round(Number.parseFloat(seconds) * 1000)
}

function errorText(value: unknown): string | null {
  if (value === undefined || value === null) return null
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

export function extractRow(context: DrainContext): typeof logEvents.$inferSelect {
  const {event, request} = context
  const data = Object.fromEntries(
    Object.entries(event).filter(([key, value]) => !INDEXED_FIELDS.includes(key) && value !== undefined),
  )
  return {
    id: crypto.randomUUID(),
    timestamp: event.timestamp,
    level: event.level,
    service: event.service,
    environment: event.environment,
    message: coalesceString(event.message),
    method: coalesceString(request?.method, event.method),
    path: coalesceString(request?.path, event.path),
    status: typeof event.status === 'number' ? event.status : null,
    durationMs: parseDurationMs(event),
    requestId: coalesceString(request?.requestId, event.requestId),
    source: coalesceString(event.source),
    sessionId: coalesceString(event.sessionId),
    error: errorText(event.error),
    data: Object.keys(data).length > 0 ? JSON.stringify(data) : null,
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

export function retentionToCron(retention: Retention): string {
  const halfMinutes = Math.max(1, Math.floor(retention.totalMinutes / 2))
  if (halfMinutes < 60) return `*/${halfMinutes} * * * *`
  const halfHours = Math.floor(halfMinutes / 60)
  if (halfHours >= 24) return '0 3 * * *'
  return `0 */${halfHours} * * *`
}

const FLUSH_WAIT = '2 seconds'

export function layer(retention: Retention, environment: string) {
  return Layer.effect(
    Service,
    Effect.gen(function* () {
      const ready = yield* Deferred.make<ConcivDb>()
      const inserted = yield* PubSub.unbounded<StoredLogEvent>()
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

      const batches = createDrainPipeline<DrainContext>({
        onDropped: (events) => Effect.runSync(Ref.update(dropped, (count) => count + events.length)),
      })((batch) => run(store(batch).pipe(Effect.withTracerEnabled(false))))

      yield* Effect.addFinalizer(() =>
        Deferred.isDone(ready).pipe(
          Effect.flatMap((bound) =>
            bound ? Effect.promise(() => batches.flush()).pipe(Effect.timeout(FLUSH_WAIT), Effect.ignore) : Effect.void,
          ),
        ),
      )

      const flush = Effect.promise(() => batches.flush()).pipe(Effect.withSpan('core.logs.flush'))

      const rows = Deferred.await(ready).pipe(
        Effect.map((db) => LogRows.Service.of({...logRows(db), insert: (written) => save(db, written)})),
      )

      const flushed = rows.pipe(Effect.tap(flush))

      const cleanup = Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis
        const cutoff = new Date(now - retention.totalMs).toISOString()
        const deleted = yield* Logs.deleteBefore(cutoff).pipe(Effect.provideServiceEffect(LogRows.Service, rows))
        yield* Effect.logDebug('[logs] cleanup deleted the logs older than the retention').pipe(
          Effect.annotateLogs({retentionMinutes: retention.totalMinutes, cutoff, deleted}),
        )
        return {result: 'success', deleted} satisfies LogsCleanupOutput
      }).pipe(
        Effect.catchDefect((error) =>
          Effect.logWarning('[logs] the cleanup of the stored logs failed').pipe(
            Effect.annotateLogs({error}),
            Effect.as({result: 'error', deleted: 0} satisfies LogsCleanupOutput),
          ),
        ),
        Effect.withSpan('core.logs.cleanup'),
      )

      yield* cleanup.pipe(
        Effect.andThen(Effect.repeat(cleanup, Schedule.cron(Cron.parseUnsafe(retentionToCron(retention))))),
        Effect.ignore,
        Effect.forkScoped,
      )

      return Service.of({
        drain: (event) => batches({event}),
        bind: (db) => Deferred.succeed(ready, db).pipe(Effect.asVoid),
        query: (input) => Logs.query(input).pipe(Effect.provideServiceEffect(LogRows.Service, flushed)),
        attributes: (input) => Logs.attributes(input).pipe(Effect.provideServiceEffect(LogRows.Service, flushed)),
        write: (events) =>
          Clock.currentTimeMillis.pipe(
            Effect.flatMap((now) => Logs.write(events, now, environment)),
            Effect.provideServiceEffect(LogRows.Service, rows),
          ),
        tail: Stream.fromPubSub(inserted).pipe(Stream.map(toLogEvent)),
        cleanup,
        dropped: Ref.get(dropped),
      })
    }),
  )
}
