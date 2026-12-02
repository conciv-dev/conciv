import type {Environment} from '@marcbachmann/cel-js'
import {getTableColumns, lt, sql, type SQL} from 'drizzle-orm'
import {Context, Cron, Deferred, Effect, Layer, PubSub, Result, Schedule, Stream} from 'effect'
import type {DrainContext, EvlogError, WideEvent} from 'evlog'
import {createDrainPipeline} from 'evlog/pipeline'
import {z} from 'zod'
import type {Retention} from '@conciv/types/config-types'
import type {LogGroup, LogsAttributesInput, LogsAttributesOutput, LogsQueryInput} from '@conciv/protocol'
import {engineErrors} from '@conciv/errors'
import type {ConcivDb} from '../../db/connection.js'
import {logEvents} from '../../db/schema.js'
import {
  attributeKeysSql,
  attributeValuesSql,
  decodeCursor,
  encodeCursor,
  groupedSql,
  isGrouped,
  orderSql,
  rawQuery,
  readAttributeKeys,
  readAttributeValues,
  readGroup,
} from './log-query.js'
import {logsWhereError, makeWhereEnvironment} from '@conciv/protocol/log-where'
import {redactLogEvent} from '@conciv/protocol/log-redact'
import {compileWhere} from './log-where.js'

export type LogRow = Omit<typeof logEvents.$inferSelect, 'plugin' | 'kind' | 'traceId'>

export type LogsQueryResult = {
  readonly events: readonly LogRow[]
  readonly groups: readonly LogGroup[]
  readonly next: string | null
}

export type CleanupResult = {readonly result: 'success' | 'error'; readonly deleted: number}

export interface Interface {
  readonly drain: (event: WideEvent) => void
  readonly bind: (db: ConcivDb) => Effect.Effect<void>
  readonly query: (input: LogsQueryInput) => Effect.Effect<LogsQueryResult, EvlogError>
  readonly attributes: (input: LogsAttributesInput) => Effect.Effect<LogsAttributesOutput, EvlogError>
  readonly tail: Stream.Stream<LogRow>
  readonly cleanup: Effect.Effect<CleanupResult>
  readonly flush: Effect.Effect<void>
  readonly dropped: () => number
  readonly followRedact: <E>(saved: Stream.Stream<boolean, E>) => Effect.Effect<void, E>
}

export const Service = Context.Service<Interface>('@conciv/LogStore')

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

export function parseDurationMs(event: WideEvent): number | null {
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

export function extractRow(context: DrainContext): LogRow {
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

const {plugin: _plugin, kind: _kind, traceId: _traceId, ...storedColumns} = getTableColumns(logEvents)

const SortValueSchema = z.union([z.string(), z.number(), z.null()]).catch(null)

function readCursor(input: LogsQueryInput) {
  if (input.cursor === undefined) return Effect.succeed(undefined)
  const cursor = decodeCursor(input.cursor)
  if (cursor === undefined)
    return Effect.fail(engineErrors.BAD_REQUEST({message: 'the logs cursor is not one a logs.query page returned'}))
  return Effect.succeed(cursor)
}

function readWhere(environment: Environment, where: string | undefined) {
  if (where === undefined || where.trim().length === 0) return Effect.succeed(undefined)
  const compiled = compileWhere(environment, where)
  if (Result.isSuccess(compiled)) return Effect.succeed<SQL | undefined>(compiled.success)
  return Effect.fail(logsWhereError(compiled.failure))
}

function readRows(db: ConcivDb, input: LogsQueryInput, where: SQL | undefined) {
  return Effect.gen(function* () {
    const query = rawQuery(input, where, yield* readCursor(input))
    const found = yield* db
      .select({...storedColumns, sortValue: sql<unknown>`${query.sort}`})
      .from(logEvents)
      .where(query.where)
      .orderBy(...orderSql(query))
      .limit(input.limit + 1)
      .pipe(Effect.orDie)
    const page = found.slice(0, input.limit)
    const last = page.at(-1)
    const events = page.map(({sortValue: _sortValue, ...row}) => row)
    const next =
      found.length > input.limit && last !== undefined
        ? encodeCursor({value: SortValueSchema.parse(last.sortValue), id: last.id})
        : null
    return {events, groups: [], next} satisfies LogsQueryResult
  })
}

function readGroups(db: ConcivDb, input: LogsQueryInput, where: SQL | undefined) {
  return db.all(groupedSql(input, where)).pipe(
    Effect.orDie,
    Effect.map((rows) => ({events: [], groups: rows.map((row) => readGroup(row, input)), next: null})),
  )
}

function readAttributes(db: ConcivDb, input: LogsAttributesInput, where: SQL | undefined) {
  if (input.key === undefined)
    return db.all(attributeKeysSql(input, where)).pipe(
      Effect.orDie,
      Effect.map((rows) => ({keys: readAttributeKeys(rows), values: []})),
    )
  return db.all(attributeValuesSql(input, where, input.key)).pipe(
    Effect.orDie,
    Effect.map((rows) => ({keys: [], values: readAttributeValues(rows)})),
  )
}

const FLUSH_WAIT = '2 seconds'

export function layer(retention: Retention) {
  return Layer.effect(
    Service,
    Effect.gen(function* () {
      const ready = yield* Deferred.make<ConcivDb>()
      const inserted = yield* PubSub.unbounded<LogRow>()
      const counts = {dropped: 0}
      const redaction = {on: false}
      const environment = makeWhereEnvironment()
      const services = yield* Effect.context<never>()
      const run = Effect.runPromiseWith(services)

      const insert = (db: ConcivDb, rows: LogRow[]) =>
        db
          .insert(logEvents)
          .values(rows)
          .pipe(Effect.retry({schedule: Schedule.exponential('500 millis'), times: 2, while: (error) => isBusy(error)}))

      const store = (batch: DrainContext[]) =>
        Effect.gen(function* () {
          if (batch.length === 0) return
          const db = yield* Deferred.await(ready)
          if (redaction.on) yield* Effect.promise(() => Promise.all(batch.map(({event}) => redactLogEvent(event))))
          const rows = batch.map(extractRow)
          const written = yield* insert(db, rows).pipe(Effect.result)
          if (Result.isFailure(written)) {
            counts.dropped += rows.length
            return
          }
          yield* PubSub.publishAll(inserted, rows)
        })

      const batches = createDrainPipeline<DrainContext>({
        batch: {size: 50, intervalMs: 1000},
        onDropped: (events) => {
          counts.dropped += events.length
        },
      })((batch) => run(store(batch).pipe(Effect.withTracerEnabled(false))))

      const flush = Deferred.isDone(ready).pipe(
        Effect.flatMap((bound) =>
          bound ? Effect.promise(() => batches.flush()).pipe(Effect.timeout(FLUSH_WAIT), Effect.ignore) : Effect.void,
        ),
      )

      yield* Effect.addFinalizer(() => flush)

      const cleanup = Effect.gen(function* () {
        const db = yield* Deferred.await(ready)
        const cutoff = new Date(Date.now() - retention.totalMs).toISOString()
        const deleted = yield* db.delete(logEvents).where(lt(logEvents.createdAt, cutoff)).returning({id: logEvents.id})
        yield* Effect.logDebug('[logs] cleanup deleted the logs older than the retention').pipe(
          Effect.annotateLogs({retentionMinutes: retention.totalMinutes, cutoff, deleted: deleted.length}),
        )
        return {result: 'success', deleted: deleted.length} satisfies CleanupResult
      }).pipe(
        Effect.catch((error) =>
          Effect.logWarning('[logs] the cleanup of the stored logs failed').pipe(
            Effect.annotateLogs({error}),
            Effect.as({result: 'error', deleted: 0} satisfies CleanupResult),
          ),
        ),
        Effect.withTracerEnabled(false),
      )

      yield* cleanup.pipe(
        Effect.andThen(Effect.repeat(cleanup, Schedule.cron(Cron.parseUnsafe(retentionToCron(retention))))),
        Effect.ignore,
        Effect.forkScoped,
      )

      return Service.of({
        drain: (event) => batches({event}),
        bind: (db) => Deferred.succeed(ready, db).pipe(Effect.asVoid),
        query: (input) =>
          Effect.gen(function* () {
            const where = yield* readWhere(environment, input.where)
            const db = yield* Deferred.await(ready)
            yield* Effect.promise(() => batches.flush())
            return yield* isGrouped(input) ? readGroups(db, input, where) : readRows(db, input, where)
          }).pipe(Effect.withTracerEnabled(false)),
        attributes: (input) =>
          Effect.gen(function* () {
            const where = yield* readWhere(environment, input.where)
            const db = yield* Deferred.await(ready)
            yield* Effect.promise(() => batches.flush())
            return yield* readAttributes(db, input, where)
          }).pipe(Effect.withTracerEnabled(false)),
        tail: Stream.fromPubSub(inserted),
        cleanup,
        flush,
        dropped: () => counts.dropped,
        followRedact: (saved) =>
          Stream.runForEach(saved, (on) =>
            Effect.sync(() => {
              redaction.on = on
            }),
          ),
      })
    }),
  )
}
