import type {Environment} from '@marcbachmann/cel-js'
import {eq, getTableColumns, lt, sql, type SQL} from 'drizzle-orm'
import {Context, Cron, Deferred, Effect, Layer, PubSub, Result, Schedule, Stream} from 'effect'
import type {DrainContext, EvlogError, WideEvent} from 'evlog'
import {createDrainPipeline} from 'evlog/pipeline'
import {z} from 'zod'
import type {Retention} from '@conciv/types/config-types'
import type {LogGroup, LogsAttributes, LogsAttributesOutput, LogsQuery} from '@conciv/protocol'
import {logsWhereError, makeWhereEnvironment} from '@conciv/protocol/log-where'
import {engineErrors} from '@conciv/errors'
import type {ConcivDb} from '../../db/connection.js'
import {logEvents} from '../../db/schema.js'
import type * as LogLevel from './log-level.js'
import {
  attributeKeysSql,
  attributeValuesSql,
  groupedSql,
  isGrouped,
  orderSql,
  rawQuery,
  readAttributeKeys,
  readAttributeValues,
  readGroup,
  sortSql,
} from './log-query.js'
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
  readonly query: (input: LogsQuery) => Effect.Effect<LogsQueryResult, EvlogError>
  readonly attributes: (input: LogsAttributes) => Effect.Effect<LogsAttributesOutput, EvlogError>
  readonly tail: Stream.Stream<LogRow>
  readonly cleanup: Effect.Effect<CleanupResult>
  readonly dropped: () => number
}

export const Service = Context.Service<Interface>('@conciv/LogStore')

export function queryStored(store: Interface, levels: LogLevel.Interface, input: LogsQuery) {
  return Effect.gen(function* () {
    const {engine} = yield* levels.get
    const found = yield* store.query(input)
    return {level: engine, events: [...found.events], groups: [...found.groups], next: found.next}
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

function readCursor(db: ConcivDb, input: LogsQuery) {
  const id = input.cursor
  if (id === undefined) return Effect.succeed(undefined)
  return db
    .select({value: sql<unknown>`${sortSql(input)}`})
    .from(logEvents)
    .where(eq(logEvents.id, id))
    .limit(1)
    .pipe(
      Effect.orDie,
      Effect.flatMap(([row]) =>
        row === undefined
          ? Effect.fail(
              engineErrors.BAD_REQUEST({
                message: 'the logs cursor names no stored row; query again from the first page',
              }),
            )
          : Effect.succeed({value: SortValueSchema.parse(row.value), id}),
      ),
    )
}

function readWhere(environment: Environment, where: string | undefined) {
  if (where === undefined || where.trim().length === 0) return Effect.succeed(undefined)
  const compiled = compileWhere(environment, where)
  if (Result.isSuccess(compiled)) return Effect.succeed<SQL | undefined>(compiled.success)
  return Effect.fail(logsWhereError(compiled.failure))
}

function readRows(db: ConcivDb, input: LogsQuery, where: SQL | undefined) {
  return Effect.gen(function* () {
    const query = rawQuery(input, where, yield* readCursor(db, input))
    const found = yield* db
      .select(storedColumns)
      .from(logEvents)
      .where(query.where)
      .orderBy(...orderSql(query))
      .limit(input.limit + 1)
      .pipe(Effect.orDie)
    const events = found.slice(0, input.limit)
    const last = events.at(-1)
    const next = found.length > input.limit && last !== undefined ? last.id : null
    return {events, groups: [], next} satisfies LogsQueryResult
  })
}

function readGroups(db: ConcivDb, input: LogsQuery, where: SQL | undefined) {
  return db.all(groupedSql(input, where)).pipe(
    Effect.orDie,
    Effect.map((rows) => ({events: [], groups: rows.map((row) => readGroup(row, input)), next: null})),
  )
}

function readAttributes(db: ConcivDb, input: LogsAttributes, where: SQL | undefined) {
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
          const rows = batch.map(extractRow)
          const written = yield* insert(db, rows).pipe(Effect.result)
          if (Result.isFailure(written)) {
            counts.dropped += rows.length
            return
          }
          yield* PubSub.publishAll(inserted, rows)
        })

      const batches = createDrainPipeline<DrainContext>({
        onDropped: (events) => {
          counts.dropped += events.length
        },
      })((batch) => run(store(batch)))

      yield* Effect.addFinalizer(() =>
        Deferred.isDone(ready).pipe(
          Effect.flatMap((bound) =>
            bound ? Effect.promise(() => batches.flush()).pipe(Effect.timeout(FLUSH_WAIT), Effect.ignore) : Effect.void,
          ),
        ),
      )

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
          }),
        attributes: (input) =>
          Effect.gen(function* () {
            const where = yield* readWhere(environment, input.where)
            const db = yield* Deferred.await(ready)
            yield* Effect.promise(() => batches.flush())
            return yield* readAttributes(db, input, where)
          }),
        tail: Stream.fromPubSub(inserted),
        cleanup,
        dropped: () => counts.dropped,
      })
    }),
  )
}
