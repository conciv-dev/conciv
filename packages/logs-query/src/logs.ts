import {Effect, Option, Result, Sink, Stream} from 'effect'
import type {EvlogError} from 'evlog'
import {EvlogLogger} from 'evlog/effect'
import {isUndefined, omitBy, uniq} from 'es-toolkit'
import {
  isRowField,
  type ClientLogEvent,
  type LogEvent,
  type LogsAttributes,
  type LogsAttributesOutput,
  type LogsQuery,
  type LogsQueryOutput,
  type LogsTailInput,
  type RowField,
} from '@conciv/protocol'
import {engineErrors} from '@conciv/errors'
import {
  acceptsRow,
  compileWhere,
  logsWhereError,
  makeWhereEnvironment,
  type CompiledWhere,
  type RowOutcome,
} from './where.js'
import {
  attributeFields,
  attributeKeys,
  countKeys,
  finishGroups,
  groupFields,
  groupKeys,
  rankCounts,
  refuseKeys,
  SCAN_CAP,
  sortValue,
  toGroupCounts,
  toLogEvent,
  toRecord,
  toValueCounts,
  type KeyCount,
  type ReadKeys,
  type StoredLogEvent,
} from './rows.js'
import {clientEventRow} from './client-event.js'
import * as LogRows from './log-rows.js'

export type LogsQueryResult = Omit<LogsQueryOutput, 'level'>

type Window = {
  readonly since?: string | undefined
  readonly until?: string | undefined
  readonly text?: string | undefined
}

type Scan = {
  readonly scanned: number
  readonly matched: number
  readonly skipped: number
  readonly code: string | undefined
}

type RowScan = {readonly scan: Scan; readonly events: readonly StoredLogEvent[]}

type CountScan = {readonly scan: Scan; readonly counts: Map<string, KeyCount>}

const NOTHING_SCANNED: Scan = {scanned: 0, matched: 0, skipped: 0, code: undefined}

const ROWS_PAGE = 500

const SCAN_PAGE = 10_000

function record(facts: Readonly<Record<string, unknown>>) {
  return Effect.annotateCurrentSpan(facts).pipe(
    Effect.andThen(Effect.serviceOption(EvlogLogger)),
    Effect.map(Option.map((logger) => logger.set({logs: facts}))),
    Effect.asVoid,
  )
}

function readWhere(where: string | undefined) {
  const compiled = compileWhere(makeWhereEnvironment(), where)
  if (Result.isSuccess(compiled)) return Effect.succeed<CompiledWhere>(compiled.success)
  return Effect.fail(logsWhereError(compiled.failure))
}

function checkKeys(keys: readonly string[]) {
  const refused = refuseKeys(keys)
  return refused === undefined ? Effect.void : Effect.fail(engineErrors.BAD_REQUEST({message: refused}))
}

function countScan(scan: Scan, outcome: RowOutcome): Scan {
  const scanned = scan.scanned + 1
  if (outcome.kind === 'match') return {...scan, scanned, matched: scan.matched + 1}
  if (outcome.kind === 'miss') return {...scan, scanned}
  return {...scan, scanned, skipped: scan.skipped + 1, code: scan.skipped === 0 ? outcome.code : scan.code}
}

function reportScan({scanned, matched, skipped, code}: Scan) {
  const annotated = record({scanned, matched, skipped})
  if (skipped === 0) return annotated
  return annotated.pipe(
    Effect.andThen(Effect.logDebug('[logs] rows the where could not evaluate do not match')),
    Effect.annotateLogs({skipped, error: code}),
  )
}

function readFields(compiled: CompiledWhere): string {
  return [...compiled.fields].toSorted().join(',')
}

function annotatePushdown(compiled: CompiledWhere) {
  return record({
    whereFields: readFields(compiled),
    complete: compiled.complete,
    pushed: uniq(compiled.pushed.map((condition) => condition.column)).join(','),
  })
}

function readNarrow(window: Window, compiled: CompiledWhere): LogRows.Narrow {
  return {since: window.since, until: window.until, text: window.text, pushed: compiled.pushed}
}

const checkScanCap = Effect.fn('core.logs.checkScanCap')(function* (narrow: LogRows.Narrow) {
  const rows = yield* LogRows.Service
  const count = yield* rows.count(narrow)
  yield* record({count})
  if (count > SCAN_CAP) return yield* Effect.fail(engineErrors.LOGS_TOO_BROAD({cap: SCAN_CAP}))
})

function readOrder(order: LogsQuery['order']): LogRows.RowOrder {
  if (order === undefined || !isRowField(order.by)) return {by: 'timestamp', dir: order?.dir ?? 'desc'}
  return {by: order.by, dir: order.dir}
}

function readCursor(rows: LogRows.Interface, id: string | undefined, by: RowField) {
  if (id === undefined) return Effect.succeed(undefined)
  return rows.find(id).pipe(
    Effect.flatMap((row) =>
      row === undefined
        ? Effect.fail(
            engineErrors.BAD_REQUEST({
              message: 'the logs cursor names no stored row; query again from the first page',
            }),
          )
        : Effect.succeed<LogRows.Cursor>({value: sortValue(row, by), id}),
    ),
  )
}

function nextCursor(found: readonly StoredLogEvent[], page: LogRows.RowPage): Option.Option<LogRows.Cursor> {
  const last = found.at(-1)
  if (found.length < page.size || last === undefined) return Option.none()
  return Option.some({value: sortValue(last, page.order.by), id: last.id})
}

function rowPage(events: readonly StoredLogEvent[], limit: number): LogsQueryResult {
  const kept = events.slice(0, limit).map(toLogEvent)
  const last = kept.at(-1)
  return {events: kept, groups: [], next: events.length > limit && last !== undefined ? last.id : null}
}

const readRows = Effect.fn('core.logs.readRows')(function* (input: LogsQuery, compiled: CompiledWhere) {
  const rows = yield* LogRows.Service
  const narrow = readNarrow(input, compiled)
  const order = readOrder(input.order)
  const size = compiled.complete ? input.limit + 1 : Math.max(input.limit + 1, ROWS_PAGE)
  if (!compiled.complete) yield* checkScanCap(narrow)
  const readData = compiled.fields.has('data')
  const first = yield* readCursor(rows, input.cursor, order.by)
  const paged = Stream.paginate(first, (after: LogRows.Cursor | undefined) => {
    const page = {order, after, size}
    return rows.page(narrow, page).pipe(Effect.map((found) => [found, nextCursor(found, page)] as const))
  })
  const found = yield* Stream.run(
    paged,
    Sink.reduceWhile(
      (): RowScan => ({scan: NOTHING_SCANNED, events: []}),
      (state) => state.events.length <= input.limit,
      (state, row: StoredLogEvent): RowScan => {
        const outcome = acceptsRow(compiled, toRecord(row, readData))
        const scan = countScan(state.scan, outcome)
        return {scan, events: outcome.kind === 'match' ? [...state.events, row] : state.events}
      },
    ),
  )
  yield* reportScan(found.scan)
  return rowPage(found.events, input.limit)
})

const scanCounts = Effect.fn('core.logs.scan')(function* (
  narrow: LogRows.Narrow,
  compiled: CompiledWhere,
  wanted: readonly string[],
  readKeys: ReadKeys,
) {
  const rows = yield* LogRows.Service
  yield* checkScanCap(narrow)
  const fields = new Set([...compiled.fields, ...wanted, 'id'])
  const readData = fields.has('data')
  const scanned = Stream.paginate('', (after: string) =>
    rows.scan(narrow, {after, size: SCAN_PAGE, fields}).pipe(
      Effect.map((found) => {
        const last = found.at(-1)
        return [
          found,
          found.length < SCAN_PAGE || last === undefined ? Option.none() : Option.some(String(last['id'])),
        ] as const
      }),
    ),
  )
  const counted = yield* Stream.runFold(
    scanned,
    (): CountScan => ({scan: NOTHING_SCANNED, counts: new Map()}),
    (state, row) => {
      const read = toRecord(row, readData)
      const outcome = acceptsRow(compiled, read)
      const scan = countScan(state.scan, outcome)
      return {scan, counts: outcome.kind === 'match' ? countKeys(state.counts, readKeys(read)) : state.counts}
    },
  )
  yield* reportScan(counted.scan)
  return [...counted.counts.values()]
})

const readGroups = Effect.fn('core.logs.readGroups')(function* (input: LogsQuery, compiled: CompiledWhere) {
  const rows = yield* LogRows.Service
  const narrow = readNarrow(input, compiled)
  const counts = compiled.complete
    ? yield* rows.groupCounts(narrow, input)
    : toGroupCounts(yield* scanCounts(narrow, compiled, groupFields(input), groupKeys(input)))
  const groups = finishGroups(counts, input)
  yield* record({counted: counts.length, groups: groups.length})
  return {events: [], groups, next: null} satisfies LogsQueryResult
})

const countAttributes = Effect.fn('core.logs.countAttributes')(function* (
  input: LogsAttributes,
  narrow: LogRows.Narrow,
) {
  const rows = yield* LogRows.Service
  const counts =
    input.key === undefined ? yield* rows.keyCounts(narrow) : yield* rows.valueCounts(narrow, input.key, input.limit)
  yield* record({counted: counts.length})
  return counts
})

function readAttributes(
  input: LogsAttributes,
  compiled: CompiledWhere,
): Effect.Effect<LogsAttributesOutput, EvlogError, LogRows.Interface> {
  return Effect.gen(function* () {
    const narrow = readNarrow(input, compiled)
    const counts = compiled.complete
      ? yield* countAttributes(input, narrow)
      : toValueCounts(yield* scanCounts(narrow, compiled, attributeFields(input.key), attributeKeys(input.key)))
    const ranked = rankCounts(counts, input.limit)
    if (input.key !== undefined)
      return {keys: [], values: ranked.flatMap(({value, count}) => (value === null ? [] : [{value, count}]))}
    return {keys: ranked.map(({value, count}) => ({key: String(value), count})), values: []}
  })
}

export const query = Effect.fn('core.logs.query')(function* (input: LogsQuery) {
  yield* record(
    omitBy(
      {
        whereLength: input.where?.length,
        groupBy: input.groupBy?.join(','),
        bucket: input.bucket,
        limit: input.limit,
      },
      isUndefined,
    ),
  )
  const compiled = yield* readWhere(input.where)
  yield* annotatePushdown(compiled)
  yield* checkKeys(input.groupBy ?? [])
  const grouped = (input.groupBy?.length ?? 0) > 0 || input.bucket !== undefined
  return yield* grouped ? readGroups(input, compiled) : readRows(input, compiled)
})

export const attributes = Effect.fn('core.logs.attributes')(function* (input: LogsAttributes) {
  yield* record(omitBy({whereLength: input.where?.length, key: input.key, limit: input.limit}, isUndefined))
  const compiled = yield* readWhere(input.where)
  yield* annotatePushdown(compiled)
  yield* checkKeys(input.key === undefined ? [] : [input.key])
  return yield* readAttributes(input, compiled)
})

export const write = Effect.fn('core.logs.write')(function* (
  events: readonly ClientLogEvent[],
  now: number,
  environment: string,
) {
  yield* record({events: events.length})
  if (events.length === 0) return
  const rows = yield* LogRows.Service
  yield* rows.insert(events.map((event) => clientEventRow(event, now, environment)))
})

export function deleteBefore(cutoff: string) {
  return LogRows.Service.use((rows) => rows.deleteBefore(cutoff)).pipe(Effect.tap((deleted) => record({deleted})))
}

export const tail = Effect.fn('core.logs.tail')(function* (input: LogsTailInput) {
  yield* record(omitBy({whereLength: input.where?.length}, isUndefined))
  const compiled = yield* readWhere(input.where)
  yield* record({whereFields: readFields(compiled)})
  const levels: readonly string[] | undefined = input.level
  return (row: LogEvent) =>
    (input.source === undefined || row.source === input.source) &&
    (levels?.includes(row.level) ?? true) &&
    acceptsRow(compiled, {...toRecord(row, false), data: row.data ?? {}}).kind === 'match'
})
