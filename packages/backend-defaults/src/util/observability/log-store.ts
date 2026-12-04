import type {Environment} from '@marcbachmann/cel-js'
import {and, eq, gt, lt, type SQL} from 'drizzle-orm'
import {Clock, Context, Cron, Deferred, Effect, Layer, Option, PubSub, Result, Schedule, Stream} from 'effect'
import type {DrainContext, EvlogError, WideEvent} from 'evlog'
import {EvlogLogger} from 'evlog/effect'
import {createDrainPipeline} from 'evlog/pipeline'
import {isUndefined, omitBy, uniq} from 'es-toolkit'
import {z} from 'zod'
import type {Retention} from '@conciv/types/config-types'
import type {
  ClientLogEvent,
  LogEvent,
  LogGroup,
  LogsAttributes,
  LogsAttributesOutput,
  LogsQuery,
} from '@conciv/protocol'
import {engineErrors} from '@conciv/errors'
import {
  acceptsRow,
  compileWhere,
  logsWhereError,
  makeWhereEnvironment,
  type CompiledWhere,
} from '@internal/logs-query/where'
import {
  ATTRIBUTE_FIELDS,
  finishGroups,
  presentKeys,
  rankCounts,
  readKey,
  refuseKeys,
  SCAN_CAP,
  toLogEvent,
  toRecord,
  bucketStart,
  type KeyValue,
  type ValueCount,
} from '@internal/logs-query/rows'
import {clientEventRow} from '@internal/logs-query/client-event'
import type {ConcivDb} from '../../db/connection.js'
import {logEvents} from '../../db/schema.js'
import type * as LogLevel from './log-level.js'
import {
  afterCursor,
  columnFor,
  countSql,
  dataKeyCountsSql,
  fieldCountsSql,
  groupsSql,
  narrowSql,
  orderSql,
  readCount,
  readDataKeyCounts,
  readFieldCounts,
  readGroupCounts,
  readValueCounts,
  selectedColumns,
  valueCountsSql,
  type Cursor,
} from './log-query.js'

type LogRow = typeof logEvents.$inferSelect

export type LogsQueryResult = {
  readonly events: readonly LogEvent[]
  readonly groups: readonly LogGroup[]
  readonly next: string | null
}

export type CleanupResult = {readonly result: 'success' | 'error'; readonly deleted: number}

export interface Interface {
  readonly drain: (event: WideEvent) => void
  readonly bind: (db: ConcivDb) => Effect.Effect<void>
  readonly query: (input: LogsQuery) => Effect.Effect<LogsQueryResult, EvlogError>
  readonly attributes: (input: LogsAttributes) => Effect.Effect<LogsAttributesOutput, EvlogError>
  readonly write: (events: readonly ClientLogEvent[]) => Effect.Effect<void>
  readonly tail: Stream.Stream<LogEvent>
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

const SortValueSchema = z.union([z.string(), z.number(), z.null()]).catch(null)

const ROWS_PAGE = 500

const SCAN_PAGE = 10_000

function readCursor(db: ConcivDb, input: LogsQuery) {
  const id = input.cursor
  if (id === undefined) return Effect.succeed(undefined)
  return db
    .select({value: columnFor(input.order?.by ?? 'timestamp')})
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
          : Effect.succeed<Cursor>({value: SortValueSchema.parse(row.value), id}),
      ),
    )
}

function readWhere(environment: Environment, where: string | undefined) {
  const compiled = compileWhere(environment, where)
  if (Result.isSuccess(compiled)) return Effect.succeed<CompiledWhere>(compiled.success)
  return Effect.fail(logsWhereError(compiled.failure))
}

function checkKeys(keys: readonly string[]) {
  const refused = refuseKeys(keys)
  return refused === undefined ? Effect.void : Effect.fail(engineErrors.BAD_REQUEST({message: refused}))
}

function record(facts: Readonly<Record<string, unknown>>) {
  return Effect.annotateCurrentSpan(facts).pipe(
    Effect.andThen(Effect.serviceOption(EvlogLogger)),
    Effect.map(Option.map((logger) => logger.set({logs: facts}))),
    Effect.asVoid,
  )
}

type Skipped = {count: number; first: unknown}

function accepting(compiled: CompiledWhere, skipped: Skipped) {
  return (record: Readonly<Record<string, unknown>>) =>
    acceptsRow(compiled, record, (error) => {
      skipped.first = skipped.count === 0 ? error : skipped.first
      skipped.count += 1
    })
}

function reportScan(scanned: number, matched: number, skipped: Skipped) {
  const annotated = record({scanned, matched, skipped: skipped.count})
  if (skipped.count === 0) return annotated
  return annotated.pipe(
    Effect.andThen(Effect.logDebug('[logs] rows the where could not evaluate do not match')),
    Effect.annotateLogs({skipped: skipped.count, error: String(skipped.first)}),
  )
}

function annotatePushdown(compiled: CompiledWhere) {
  return record({
    complete: compiled.complete,
    pushed: uniq(compiled.pushed.map((condition) => condition.column)).join(','),
  })
}

function readShape(input: LogsQuery) {
  return omitBy(
    {where: input.where, groupBy: input.groupBy?.join(','), bucket: input.bucket, limit: input.limit},
    isUndefined,
  )
}

type RowScan = {
  readonly db: ConcivDb
  readonly narrowed: SQL | undefined
  readonly by: string
  readonly direction: 'asc' | 'desc'
  readonly page: number
}

function readRowPage(scan: RowScan, cursor: Cursor | undefined) {
  const sort = columnFor(scan.by)
  const after = cursor === undefined ? undefined : afterCursor(sort, scan.direction, cursor)
  return scan.db
    .select()
    .from(logEvents)
    .where(and(scan.narrowed, after))
    .orderBy(...orderSql(sort, scan.direction))
    .limit(scan.page)
    .pipe(Effect.orDie)
}

function nextCursor(scan: RowScan, found: readonly Readonly<Record<string, unknown>>[]): Cursor | undefined {
  const last = found.at(-1)
  if (found.length < scan.page || last === undefined) return undefined
  return {value: SortValueSchema.parse(last[scan.by]), id: String(last['id'])}
}

function rowScan(db: ConcivDb, input: LogsQuery, compiled: CompiledWhere): RowScan {
  return {
    db,
    narrowed: narrowSql(input, compiled),
    by: input.order?.by ?? 'timestamp',
    direction: input.order?.dir ?? 'desc',
    page: compiled.complete ? input.limit + 1 : Math.max(input.limit + 1, ROWS_PAGE),
  }
}

function rowPage(events: readonly LogRow[], limit: number) {
  const kept = events.slice(0, limit).map(toLogEvent)
  const last = kept.at(-1)
  return {events: kept, groups: [], next: events.length > limit && last !== undefined ? last.id : null}
}

const checkScanCap = Effect.fn('core.logs.checkScanCap')(function* (db: ConcivDb, narrowed: SQL | undefined) {
  const count = readCount(yield* db.all(countSql(narrowed)).pipe(Effect.orDie))
  yield* record({count})
  if (count > SCAN_CAP) return yield* Effect.fail(engineErrors.LOGS_TOO_BROAD())
})

const readRows = Effect.fn('core.logs.readRows')(function* (db: ConcivDb, input: LogsQuery, compiled: CompiledWhere) {
  const scan = rowScan(db, input, compiled)
  if (!compiled.complete) yield* checkScanCap(db, scan.narrowed)
  const skipped: Skipped = {count: 0, first: undefined}
  const accepts = accepting(compiled, skipped)
  const readData = compiled.fields.has('data')
  const events: LogRow[] = []
  let scanned = 0
  let cursor = yield* readCursor(db, input)
  do {
    const found = yield* readRowPage(scan, cursor)
    scanned += found.length
    events.push(...found.filter((row) => accepts(toRecord(row, readData))))
    cursor = events.length > input.limit ? undefined : nextCursor(scan, found)
  } while (cursor !== undefined)
  yield* reportScan(scanned, events.length, skipped)
  return rowPage(events, input.limit)
})

type KeyCount = {readonly key: readonly KeyValue[]; readonly count: number}

type Tally = {readonly scanned: number; readonly matched: number; readonly counts: Map<string, KeyCount>}

function countKeys(counts: Map<string, KeyCount>, keys: readonly (readonly KeyValue[])[]): Map<string, KeyCount> {
  return keys.reduce((found, key) => {
    const name = JSON.stringify(key)
    return found.set(name, {key, count: (found.get(name)?.count ?? 0) + 1})
  }, counts)
}

const scanCounts = Effect.fn('core.logs.scan')(function* (
  db: ConcivDb,
  narrowed: SQL | undefined,
  compiled: CompiledWhere,
  fields: ReadonlySet<string>,
  readKeys: (record: Readonly<Record<string, unknown>>) => readonly (readonly KeyValue[])[],
) {
  yield* checkScanCap(db, narrowed)
  const readData = fields.has('data')
  const columns = selectedColumns(new Set([...fields, 'id']))
  const skipped: Skipped = {count: 0, first: undefined}
  const accepts = accepting(compiled, skipped)
  const rows = Stream.paginate('', (after: string) =>
    db
      .select(columns)
      .from(logEvents)
      .where(and(narrowed, gt(logEvents.id, after)))
      .orderBy(logEvents.id)
      .limit(SCAN_PAGE)
      .pipe(
        Effect.orDie,
        Effect.map((found) => {
          const last = found.at(-1)
          return [
            found,
            found.length < SCAN_PAGE || last === undefined ? Option.none() : Option.some(String(last['id'])),
          ] as const
        }),
      ),
  )
  const tally = yield* Stream.runFold(
    rows,
    (): Tally => ({scanned: 0, matched: 0, counts: new Map()}),
    (counted, row) => {
      const record = toRecord(row, readData)
      if (!accepts(record)) return {...counted, scanned: counted.scanned + 1}
      return {
        scanned: counted.scanned + 1,
        matched: counted.matched + 1,
        counts: countKeys(counted.counts, readKeys(record)),
      }
    },
  )
  yield* reportScan(tally.scanned, tally.matched, skipped)
  return [...tally.counts.values()]
})

function keyRoots(keys: readonly string[]): string[] {
  return keys.map((key) => key.split('.')[0] ?? key)
}

function countGroups(db: ConcivDb, input: LogsQuery, compiled: CompiledWhere, narrowed: SQL | undefined) {
  return Effect.gen(function* () {
    if (compiled.complete) return readGroupCounts(yield* db.all(groupsSql(input, narrowed)).pipe(Effect.orDie), input)
    const groupBy = input.groupBy ?? []
    const fields = new Set([...compiled.fields, ...keyRoots(groupBy), 'timestamp'])
    const counts = yield* scanCounts(db, narrowed, compiled, fields, (record) => [
      [bucketStart(String(record['timestamp']), input.bucket), ...groupBy.map((key) => readKey(record, key))],
    ])
    return counts.map(({key: [bucket = null, ...keys], count}) => ({
      keys,
      bucket: typeof bucket === 'string' ? bucket : null,
      count,
    }))
  })
}

const readGroups = Effect.fn('core.logs.readGroups')(function* (
  db: ConcivDb,
  input: LogsQuery,
  compiled: CompiledWhere,
) {
  const counts = yield* countGroups(db, input, compiled, narrowSql(input, compiled))
  const groups = finishGroups(counts, input)
  yield* record({counted: counts.length, groups: groups.length})
  return {events: [], groups, next: null}
})

const countAttributes = Effect.fn('core.logs.countAttributes')(function* (
  db: ConcivDb,
  input: LogsAttributes,
  narrowed: SQL | undefined,
) {
  const counts =
    input.key === undefined
      ? [
          ...readFieldCounts(yield* db.all(fieldCountsSql(narrowed)).pipe(Effect.orDie)),
          ...readDataKeyCounts(yield* db.all(dataKeyCountsSql(narrowed)).pipe(Effect.orDie)),
        ]
      : readValueCounts(yield* db.all(valueCountsSql(narrowed, input.key, input.limit)).pipe(Effect.orDie), input.key)
  yield* record({counted: counts.length})
  return counts
})

function scanAttributes(db: ConcivDb, input: LogsAttributes, narrowed: SQL | undefined, compiled: CompiledWhere) {
  return Effect.gen(function* () {
    const key = input.key
    const wanted = key === undefined ? [...ATTRIBUTE_FIELDS, 'data'] : keyRoots([key])
    const fields = new Set([...compiled.fields, ...wanted])
    const counts = yield* scanCounts(db, narrowed, compiled, fields, (record) =>
      key === undefined ? presentKeys(record).map((present) => [present]) : [[readKey(record, key)]],
    )
    return counts.map(({key: [value = null], count}): ValueCount => ({value, count}))
  })
}

function readAttributes(db: ConcivDb, input: LogsAttributes, compiled: CompiledWhere) {
  return Effect.gen(function* () {
    const narrowed = narrowSql(input, compiled)
    const counts = compiled.complete
      ? yield* countAttributes(db, input, narrowed)
      : yield* scanAttributes(db, input, narrowed, compiled)
    const ranked = rankCounts(counts, input.limit)
    if (input.key !== undefined)
      return {keys: [], values: ranked.flatMap(({value, count}) => (value === null ? [] : [{value, count}]))}
    return {keys: ranked.map(({value, count}) => ({key: String(value), count})), values: []}
  })
}

const FLUSH_WAIT = '2 seconds'

export function layer(retention: Retention, environment: string) {
  return Layer.effect(
    Service,
    Effect.gen(function* () {
      const ready = yield* Deferred.make<ConcivDb>()
      const inserted = yield* PubSub.unbounded<LogRow>()
      const counts = {dropped: 0}
      const where = makeWhereEnvironment()
      const services = yield* Effect.context<never>()
      const run = Effect.runPromiseWith(services)

      const insert = (db: ConcivDb, rows: LogRow[]) =>
        db
          .insert(logEvents)
          .values(rows)
          .pipe(Effect.retry({schedule: Schedule.exponential('500 millis'), times: 2, while: (error) => isBusy(error)}))

      const save = (db: ConcivDb, rows: LogRow[]) =>
        Effect.gen(function* () {
          const written = yield* insert(db, rows).pipe(Effect.result)
          if (Result.isFailure(written)) {
            counts.dropped += rows.length
            return
          }
          yield* PubSub.publishAll(inserted, rows)
        })

      const store = (batch: DrainContext[]) =>
        Effect.gen(function* () {
          if (batch.length === 0) return
          const db = yield* Deferred.await(ready)
          yield* save(db, batch.map(extractRow))
        })

      const batches = createDrainPipeline<DrainContext>({
        onDropped: (events) => {
          counts.dropped += events.length
        },
      })((batch) => run(store(batch).pipe(Effect.withTracerEnabled(false))))

      yield* Effect.addFinalizer(() =>
        Deferred.isDone(ready).pipe(
          Effect.flatMap((bound) =>
            bound ? Effect.promise(() => batches.flush()).pipe(Effect.timeout(FLUSH_WAIT), Effect.ignore) : Effect.void,
          ),
        ),
      )

      const flush = Effect.promise(() => batches.flush()).pipe(Effect.withSpan('core.logs.flush'))

      const cleanup = Effect.gen(function* () {
        const db = yield* Deferred.await(ready)
        const cutoff = new Date(Date.now() - retention.totalMs).toISOString()
        const deleted = yield* db.delete(logEvents).where(lt(logEvents.createdAt, cutoff)).returning({id: logEvents.id})
        yield* record({deleted: deleted.length})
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
        query: Effect.fn('core.logs.query')(function* (input: LogsQuery) {
          yield* record(readShape(input))
          const compiled = yield* readWhere(where, input.where)
          yield* annotatePushdown(compiled)
          yield* checkKeys(input.groupBy ?? [])
          const db = yield* Deferred.await(ready)
          yield* flush
          const grouped = (input.groupBy?.length ?? 0) > 0 || input.bucket !== undefined
          return yield* grouped ? readGroups(db, input, compiled) : readRows(db, input, compiled)
        }),
        attributes: Effect.fn('core.logs.attributes')(function* (input: LogsAttributes) {
          yield* record(omitBy({where: input.where, key: input.key, limit: input.limit}, isUndefined))
          const compiled = yield* readWhere(where, input.where)
          yield* annotatePushdown(compiled)
          yield* checkKeys(input.key === undefined ? [] : [input.key])
          const db = yield* Deferred.await(ready)
          yield* flush
          return yield* readAttributes(db, input, compiled)
        }),
        write: Effect.fn('core.logs.write')(function* (events: readonly ClientLogEvent[]) {
          yield* record({events: events.length})
          if (events.length === 0) return
          const db = yield* Deferred.await(ready)
          const now = yield* Clock.currentTimeMillis
          yield* save(
            db,
            events.map((event) => clientEventRow(event, now, environment)),
          )
        }),
        tail: Stream.fromPubSub(inserted).pipe(Stream.map(toLogEvent)),
        cleanup,
        dropped: () => counts.dropped,
      })
    }),
  )
}
