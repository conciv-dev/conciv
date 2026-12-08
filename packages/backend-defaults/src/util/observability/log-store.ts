import {Clock, Context, Deferred, Effect, Layer, PubSub, Ref, Result, Schedule, Stream} from 'effect'
import type {DrainContext, EvlogError} from 'evlog'
import {createDrainPipeline} from 'evlog/pipeline'
import {omit} from 'es-toolkit'
import {z} from 'zod'
import type {Retention} from '@conciv/types/config-types'
import type {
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
import type * as LogSettings from './log-settings.js'
import {insertRows, logRows} from './log-query.js'
import {forkRetentionCleanup} from '../retention.js'
import {jsonText} from './shared.js'

export interface Interface {
  readonly drain: (context: DrainContext) => void
  readonly flush: Effect.Effect<void>
  readonly bind: (db: ConcivDb) => Effect.Effect<void>
  readonly query: (input: LogsQuery) => Effect.Effect<Omit<LogsQueryOutput, 'level'>, EvlogError>
  readonly attributes: (input: LogsAttributes) => Effect.Effect<LogsAttributesOutput, EvlogError>
  readonly tail: Stream.Stream<LogEvent>
  readonly cleanup: Effect.Effect<LogsCleanupOutput>
  readonly dropped: Effect.Effect<number>
}

export const Service = Context.Service<Interface>('@conciv/LogStore')

export function queryStored(store: Interface, settings: LogSettings.Interface, input: LogsQuery) {
  return Effect.gen(function* () {
    const {level} = yield* settings.current
    return {level, ...(yield* store.query(input))}
  })
}

const ALWAYS_COLUMNS: readonly string[] = ['timestamp', 'level', 'service', 'environment']

const TEXT_COLUMNS: readonly string[] = ['message', 'method', 'path', 'requestId', 'source', 'sessionId']

const SerializedErrorSchema = z.looseObject({name: z.string(), message: z.string(), stack: z.string().optional()})

function text(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

function errorColumn(value: unknown): string | null {
  if (typeof value === 'string') return text(value)
  const serialized = SerializedErrorSchema.safeParse(value)
  if (!serialized.success) return null
  const {name, message, stack} = serialized.data
  return `${name}: ${message}${stack ? `\n${stack}` : ''}`
}

function errorDetails(value: unknown): Record<string, unknown> {
  const serialized = SerializedErrorSchema.safeParse(value)
  if (!serialized.success) return {}
  return omit(serialized.data, ['name', 'message', 'stack'])
}

function parseDurationMs(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value !== 'string') return null
  const [, ms] = /^([\d.]+)\s*ms$/.exec(value) ?? []
  if (ms !== undefined) return Math.round(Number.parseFloat(ms))
  const [, seconds] = /^([\d.]+)\s*s$/.exec(value) ?? []
  return seconds === undefined ? null : Math.round(Number.parseFloat(seconds) * 1000)
}

function columnValue(key: string, value: unknown): string | number | null {
  if (TEXT_COLUMNS.includes(key)) return text(value)
  if (key === 'status') return typeof value === 'number' && Number.isSafeInteger(value) ? value : null
  if (key === 'durationMs' || key === 'duration') return parseDurationMs(value)
  if (key === 'error') return errorColumn(value)
  return null
}

export function extractRow(context: DrainContext): typeof logEvents.$inferSelect {
  const {event} = context
  const columns = Object.fromEntries(
    Object.entries(event).flatMap(([key, value]) => {
      const column = columnValue(key, value)
      return column === null ? [] : [[key, column] as const]
    }),
  )
  const details = errorDetails(event['error'])
  const data = {
    ...Object.fromEntries(
      Object.entries(event).filter(
        ([key, value]) => !ALWAYS_COLUMNS.includes(key) && !Object.hasOwn(columns, key) && value !== undefined,
      ),
    ),
    ...(Object.keys(details).length > 0 ? {error: details} : {}),
  }
  const durationMs = columns['durationMs'] ?? columns['duration']
  return {
    id: crypto.randomUUID(),
    timestamp: event.timestamp,
    level: event.level,
    service: event.service,
    environment: event.environment,
    message: text(columns['message']),
    method: text(columns['method']),
    path: text(columns['path']),
    status: typeof columns['status'] === 'number' ? columns['status'] : null,
    durationMs: typeof durationMs === 'number' ? durationMs : null,
    requestId: text(columns['requestId']),
    source: text(columns['source']),
    sessionId: text(columns['sessionId']),
    error: text(columns['error']),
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

      yield* forkRetentionCleanup(retention, cleanup)

      return Service.of({
        drain: (context) => batches(context),
        flush: Effect.asVoid(flushed),
        bind: (db) => Deferred.succeed(ready, db).pipe(Effect.asVoid),
        query: (input) => Logs.query(input).pipe(Effect.provideServiceEffect(LogRows.Service, flushed)),
        attributes: (input) => Logs.attributes(input).pipe(Effect.provideServiceEffect(LogRows.Service, flushed)),
        tail: Stream.fromPubSub(inserted).pipe(Stream.map(toLogEvent)),
        cleanup,
        dropped: Ref.get(dropped),
      })
    }),
  )
}
