import {Effect, Option, Result, Stream} from 'effect'
import {EvlogLogger} from 'evlog/effect'
import {isUndefined, omitBy, uniq} from 'es-toolkit'
import {z} from 'zod'
import type {
  ClientLogEvent,
  LogEvent,
  LogGroup,
  LogsAttributes,
  LogsAttributesOutput,
  LogsQuery,
  LogsTailInput,
} from '@conciv/protocol'
import {engineErrors} from '@conciv/errors'
import {acceptsRow, compileWhere, logsWhereError, makeWhereEnvironment, type CompiledWhere} from './where.js'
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

export type LogsQueryResult = {
  readonly events: readonly LogEvent[]
  readonly groups: readonly LogGroup[]
  readonly next: string | null
}

type Window = {
  readonly since?: string | undefined
  readonly until?: string | undefined
  readonly text?: string | undefined
}

type Skipped = {count: number; first: unknown}

type Tally = {readonly scanned: number; readonly matched: number; readonly counts: Map<string, KeyCount>}

const ROWS_PAGE = 500

const SCAN_PAGE = 10_000

const SortValueSchema = z.union([z.string(), z.number(), z.null()]).catch(null)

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

function accepting(compiled: CompiledWhere, skipped: Skipped) {
  return (row: Readonly<Record<string, unknown>>) =>
    acceptsRow(compiled, row, (error) => {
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

function readNarrow(window: Window, compiled: CompiledWhere): LogRows.Narrow {
  return {since: window.since, until: window.until, text: window.text, pushed: compiled.pushed}
}

const checkScanCap = Effect.fn('core.logs.checkScanCap')(function* (narrow: LogRows.Narrow) {
  const rows = yield* LogRows.Service
  const count = yield* rows.count(narrow)
  yield* record({count})
  if (count > SCAN_CAP) return yield* Effect.fail(engineErrors.LOGS_TOO_BROAD())
})

function readCursor(rows: LogRows.Interface, id: string | undefined, by: string) {
  if (id === undefined) return Effect.succeed(undefined)
  return rows.find(id).pipe(
    Effect.flatMap((row) => {
      const stored: Readonly<Record<string, unknown>> | undefined = row
      return stored === undefined
        ? Effect.fail(
            engineErrors.BAD_REQUEST({
              message: 'the logs cursor names no stored row; query again from the first page',
            }),
          )
        : Effect.succeed<LogRows.Cursor>({value: SortValueSchema.parse(stored[by]), id})
    }),
  )
}

function nextCursor(found: readonly StoredLogEvent[], page: LogRows.RowPage): LogRows.Cursor | undefined {
  const last: Readonly<Record<string, unknown>> | undefined = found.at(-1)
  if (found.length < page.size || last === undefined) return undefined
  return {value: SortValueSchema.parse(last[page.order.by]), id: String(last['id'])}
}

function rowPage(events: readonly StoredLogEvent[], limit: number): LogsQueryResult {
  const kept = events.slice(0, limit).map(toLogEvent)
  const last = kept.at(-1)
  return {events: kept, groups: [], next: events.length > limit && last !== undefined ? last.id : null}
}

const readRows = Effect.fn('core.logs.readRows')(function* (input: LogsQuery, compiled: CompiledWhere) {
  const rows = yield* LogRows.Service
  const narrow = readNarrow(input, compiled)
  const order: LogRows.RowOrder = {by: input.order?.by ?? 'timestamp', dir: input.order?.dir ?? 'desc'}
  const size = compiled.complete ? input.limit + 1 : Math.max(input.limit + 1, ROWS_PAGE)
  if (!compiled.complete) yield* checkScanCap(narrow)
  const skipped: Skipped = {count: 0, first: undefined}
  const accepts = accepting(compiled, skipped)
  const readData = compiled.fields.has('data')
  const events: StoredLogEvent[] = []
  let scanned = 0
  let after = yield* readCursor(rows, input.cursor, order.by)
  do {
    const page = {order, after, size}
    const found = yield* rows.page(narrow, page)
    scanned += found.length
    events.push(...found.filter((row) => accepts(toRecord(row, readData))))
    after = events.length > input.limit ? undefined : nextCursor(found, page)
  } while (after !== undefined)
  yield* reportScan(scanned, events.length, skipped)
  return rowPage(events, input.limit)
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
  const skipped: Skipped = {count: 0, first: undefined}
  const accepts = accepting(compiled, skipped)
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
    (): Tally => ({scanned: 0, matched: 0, counts: new Map()}),
    (tally, row) => {
      const read = toRecord(row, readData)
      if (!accepts(read)) return {...tally, scanned: tally.scanned + 1}
      return {scanned: tally.scanned + 1, matched: tally.matched + 1, counts: countKeys(tally.counts, readKeys(read))}
    },
  )
  yield* reportScan(counted.scanned, counted.matched, skipped)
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

function readAttributes(input: LogsAttributes, compiled: CompiledWhere) {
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
      {where: input.where, groupBy: input.groupBy?.join(','), bucket: input.bucket, limit: input.limit},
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
  yield* record(omitBy({where: input.where, key: input.key, limit: input.limit}, isUndefined))
  const compiled = yield* readWhere(input.where)
  yield* annotatePushdown(compiled)
  yield* checkKeys(input.key === undefined ? [] : [input.key])
  const found: LogsAttributesOutput = yield* readAttributes(input, compiled)
  return found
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

export function tailMatches(row: Pick<LogEvent, 'level' | 'source'>, input: LogsTailInput): boolean {
  return (
    (input.source === undefined || row.source === input.source) &&
    (input.level === undefined || input.level.some((level) => level === row.level))
  )
}
