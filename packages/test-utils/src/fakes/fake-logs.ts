import {Result} from 'effect'
import type {LogLevel} from '@conciv/types/config-types'
import {
  contractError,
  engineContractErrors,
  type ClientLogEvent,
  type LogsAttributes,
  type LogsQuery,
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
  bucketStart,
  compareRows,
  finishGroups,
  matchesText,
  presentKeys,
  rankCounts,
  readKey,
  refuseKeys,
  SCAN_CAP,
  toLogEvent,
  toRecord,
  type StoredLogEvent,
} from '@internal/logs-query/rows'
import {clientEventRow} from '@internal/logs-query/client-event'
import {channel} from './fake-channel.js'
import type {Call} from './fake-types.js'

type EventLevel = ClientLogEvent['level']

type Levels = {engine: LogLevel; widget: LogLevel; dropped: number}

type Window = Pick<LogsQuery, 'since' | 'until' | 'text'>

type TailQuery = {
  level?: readonly EventLevel[] | undefined
  source?: 'engine' | 'client' | undefined
}

const SEVERITY: readonly EventLevel[] = ['trace', 'debug', 'info', 'warn', 'error', 'fatal']

function kept(level: LogLevel, event: ClientLogEvent): boolean {
  return level !== 'off' && SEVERITY.indexOf(event.level) >= SEVERITY.indexOf(level)
}

function readWhere(environment: ReturnType<typeof makeWhereEnvironment>, where: string | undefined): CompiledWhere {
  const compiled = compileWhere(environment, where)
  if (Result.isFailure(compiled))
    throw contractError(logsWhereError(compiled.failure), engineContractErrors('LOGS_WHERE'))
  return compiled.success
}

function checkKeys(keys: readonly string[]): void {
  const refused = refuseKeys(keys)
  if (refused !== undefined)
    throw contractError(engineErrors.BAD_REQUEST({message: refused}), engineContractErrors('BAD_REQUEST'))
}

function inWindow(row: StoredLogEvent, window: Window): boolean {
  return (
    (window.since === undefined || row.timestamp >= window.since) &&
    (window.until === undefined || row.timestamp <= window.until) &&
    matchesText(row, window.text)
  )
}

function isPushed(row: StoredLogEvent, compiled: CompiledWhere): boolean {
  return compiled.pushed.every(({column, values}) => values.some((value) => value === row[column]))
}

function matching(rows: readonly StoredLogEvent[], window: Window, compiled: CompiledWhere): StoredLogEvent[] {
  const narrowed = rows.filter((row) => inWindow(row, window) && isPushed(row, compiled))
  if (!compiled.complete && narrowed.length > SCAN_CAP)
    throw contractError(engineErrors.LOGS_TOO_BROAD(), engineContractErrors('LOGS_TOO_BROAD'))
  return narrowed.filter((row) => acceptsRow(compiled, toRecord(row, true)))
}

function pageRows(rows: readonly StoredLogEvent[], input: LogsQuery, compiled: CompiledWhere) {
  const order = compareRows(input.order)
  const matched = matching(rows, input, compiled)
  const cursor = input.cursor === undefined ? undefined : rows.find((row) => row.id === input.cursor)
  if (input.cursor !== undefined && cursor === undefined)
    throw contractError(
      engineErrors.BAD_REQUEST({message: 'the logs cursor names no stored row; query again from the first page'}),
      engineContractErrors('BAD_REQUEST'),
    )
  const found = matched.filter((row) => cursor === undefined || order(row, cursor) > 0).toSorted(order)
  const events = found.slice(0, input.limit).map(toLogEvent)
  const last = events.at(-1)
  return {events, groups: [], next: found.length > input.limit && last !== undefined ? last.id : null}
}

function groupRows(rows: readonly StoredLogEvent[], input: LogsQuery, compiled: CompiledWhere) {
  const counts = matching(rows, input, compiled).map((row) => {
    const record = toRecord(row, true)
    return {
      keys: (input.groupBy ?? []).map((key) => readKey(record, key)),
      bucket: bucketStart(row.timestamp, input.bucket),
      count: 1,
    }
  })
  return {events: [], groups: finishGroups(counts, input), next: null}
}

function attributes(rows: readonly StoredLogEvent[], input: LogsAttributes, compiled: CompiledWhere) {
  const records = matching(rows, input, compiled).map((row) => toRecord(row, true))
  const key = input.key
  if (key !== undefined) {
    const values = rankCounts(
      records.map((record) => ({value: readKey(record, key), count: 1})),
      input.limit,
    )
    return {keys: [], values: values.flatMap(({value, count}) => (value === null ? [] : [{value, count}]))}
  }
  const keys = rankCounts(
    records.flatMap((record) => presentKeys(record).map((value) => ({value, count: 1}))),
    input.limit,
  )
  return {keys: keys.map(({value, count}) => ({key: String(value), count})), values: []}
}

function tailMatches(row: StoredLogEvent, query: TailQuery): boolean {
  return (
    (query.level === undefined || query.level.length === 0 || query.level.some((level) => level === row.level)) &&
    (query.source === undefined || row.source === query.source)
  )
}

export function createLogs() {
  const levels: Levels = {engine: 'error', widget: 'error', dropped: 0}
  const changes = channel<Levels>()
  const inserted = channel<StoredLogEvent>()
  const rows: StoredLogEvent[] = []
  const environment = makeWhereEnvironment()
  return {
    level: async function* (_input: unknown, call: Call) {
      const later = changes.read(call.signal)
      yield {...levels}
      yield* later
    },
    setLevel: (input: {level: LogLevel; scope: 'engine' | 'widget' | 'all'}) => {
      if (input.scope !== 'widget') levels.engine = input.level
      if (input.scope !== 'engine') levels.widget = input.level
      changes.push({...levels})
      return {...levels}
    },
    write: (input: {events: readonly ClientLogEvent[]}) => {
      const now = Date.now()
      const stored = input.events
        .filter((event) => kept(levels.widget, event))
        .map((event) => clientEventRow(event, now, 'local'))
      rows.push(...stored)
      stored.forEach((row) => inserted.push(row))
      return {ok: true as const}
    },
    query: (input: LogsQuery) => {
      const compiled = readWhere(environment, input.where)
      checkKeys(input.groupBy ?? [])
      const grouped = (input.groupBy?.length ?? 0) > 0 || input.bucket !== undefined
      return {level: levels.engine, ...(grouped ? groupRows(rows, input, compiled) : pageRows(rows, input, compiled))}
    },
    attributes: (input: LogsAttributes) => {
      const compiled = readWhere(environment, input.where)
      checkKeys(input.key === undefined ? [] : [input.key])
      return attributes(rows, input, compiled)
    },
    tail: async function* (input: TailQuery, call: Call) {
      for await (const row of inserted.read(call.signal)) if (tailMatches(row, input)) yield toLogEvent(row)
    },
    cleanup: () => ({result: 'success' as const, deleted: 0}),
  }
}
