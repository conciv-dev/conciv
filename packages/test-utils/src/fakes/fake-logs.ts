import type {Environment, ParseResult} from '@marcbachmann/cel-js'
import {Result} from 'effect'
import type {LogLevel} from '@conciv/types/config-types'
import {contractError, engineContractErrors} from '@conciv/protocol'
import {logsWhereError, makeWhereEnvironment, parseWhere, validateWhere} from '@conciv/protocol/log-where'
import {channel} from './fake-channel.js'
import type {Call} from './fake-types.js'

type EventLevel = 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal'

type Levels = {engine: LogLevel; widget: LogLevel; dropped: number}

type ClientEvent = {
  readonly level: EventLevel
  readonly timestamp: string
  readonly service: string
  readonly fields: Readonly<Record<string, unknown>>
}

type LogEvent = {
  id: string
  timestamp: string
  level: string
  service: string
  environment: string
  message: string | null
  method: string | null
  path: string | null
  status: number | null
  durationMs: number | null
  requestId: string | null
  source: string | null
  sessionId: string | null
  error: string | null
  data: string | null
  createdAt: string
}

type Query = {
  since?: string | undefined
  until?: string | undefined
  text?: string | undefined
  where?: string | undefined
  limit: number
}

type AttributesQuery = {
  since?: string | undefined
  until?: string | undefined
  where?: string | undefined
  key?: string | undefined
  limit: number
}

type AttributeValue = string | number | boolean | null

type TailQuery = {
  level?: readonly EventLevel[] | undefined
  source?: 'engine' | 'client' | undefined
}

function textField(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

function storedRow(event: ClientEvent): LogEvent {
  const {message, sessionId, error, ...data} = event.fields
  return {
    id: crypto.randomUUID(),
    timestamp: event.timestamp,
    level: event.level,
    service: event.service,
    environment: 'local',
    message: textField(message),
    method: null,
    path: null,
    status: null,
    durationMs: null,
    requestId: null,
    source: 'client',
    sessionId: textField(sessionId),
    error: error === undefined ? null : JSON.stringify(error),
    data: Object.keys(data).length > 0 ? JSON.stringify(data) : null,
    createdAt: new Date().toISOString(),
  }
}

function inRange(row: LogEvent, query: Query): boolean {
  return (
    (query.since === undefined || row.timestamp >= query.since) &&
    (query.until === undefined || row.timestamp <= query.until)
  )
}

function hasText(row: LogEvent, text: string | undefined): boolean {
  return text === undefined || [row.message, row.data].some((field) => field?.includes(text) === true)
}

function isColumn(row: LogEvent, field: string): field is keyof LogEvent {
  return Object.hasOwn(row, field)
}

function readField(row: LogEvent, field: string): unknown {
  if (isColumn(row, field)) return row[field]
  const data: unknown = row.data === null ? null : JSON.parse(row.data)
  return field
    .split('.')
    .reduce<unknown>(
      (value, key) =>
        typeof value === 'object' && value !== null && Object.hasOwn(value, key) ? Reflect.get(value, key) : null,
      data,
    )
}

function compare(left: unknown, right: unknown): number {
  if (typeof left === 'number' && typeof right === 'number') return left - right
  if (typeof left === 'boolean' || typeof right === 'boolean') return Number(left) - Number(right)
  return String(left).localeCompare(String(right))
}

function rowContext(row: LogEvent): Record<string, unknown> {
  const data: unknown = row.data === null ? {} : JSON.parse(row.data)
  const fields = typeof data === 'object' && data !== null ? data : {}
  return {...fields, ...row, data: fields}
}

function readWhere(environment: Environment, where: string | undefined): ParseResult | undefined {
  if (where === undefined || where.trim().length === 0) return undefined
  const checked = Result.flatMap(parseWhere(environment, where), (program) =>
    Result.map(validateWhere(program.ast), () => program),
  )
  if (Result.isFailure(checked))
    throw contractError(logsWhereError(checked.failure), engineContractErrors('LOGS_WHERE'))
  return checked.success
}

function holds(program: ParseResult | undefined, row: LogEvent): boolean {
  if (program === undefined) return true
  try {
    return program(rowContext(row)) === true
  } catch {
    return false
  }
}

function matcher(environment: Environment, query: Query): (row: LogEvent) => boolean {
  const program = readWhere(environment, query.where)
  return (row) => inRange(row, query) && hasText(row, query.text) && holds(program, row)
}

const ATTRIBUTE_COLUMNS = [
  'level',
  'service',
  'environment',
  'message',
  'method',
  'path',
  'status',
  'durationMs',
  'requestId',
  'source',
  'sessionId',
  'error',
] as const

function presentKeys(row: LogEvent): string[] {
  const data: unknown = row.data === null ? {} : JSON.parse(row.data)
  const fields = typeof data === 'object' && data !== null ? Object.entries(data) : []
  return [
    ...ATTRIBUTE_COLUMNS.filter((column) => row[column] !== null),
    ...fields.filter(([, value]) => value !== null).map(([key]) => key),
  ]
}

function attributeValue(value: unknown): AttributeValue {
  if (typeof value === 'string' || typeof value === 'number') return value
  if (typeof value === 'boolean') return value ? 1 : 0
  return value === null || value === undefined ? null : JSON.stringify(value)
}

function topCounts<Value>(values: readonly Value[], limit: number): {value: Value; count: number}[] {
  const counts = Map.groupBy(values, (value) => value)
  return [...counts]
    .map(([value, found]) => ({value, count: found.length}))
    .toSorted((left, right) => right.count - left.count || compare(left.value, right.value))
    .slice(0, limit)
}

function attributes(environment: Environment, rows: readonly LogEvent[], query: AttributesQuery) {
  const found = rows.filter(matcher(environment, {...query, text: undefined}))
  if (query.key === undefined) {
    const keys = topCounts(found.flatMap(presentKeys), query.limit)
    return {keys: keys.map(({value, count}) => ({key: value, count})), values: []}
  }
  const key = query.key
  const values = found.map((row) => attributeValue(readField(row, key))).filter((value) => value !== null)
  return {keys: [], values: topCounts(values, query.limit)}
}

function tailMatches(row: LogEvent, query: TailQuery): boolean {
  return (
    (query.level === undefined || query.level.length === 0 || query.level.some((level) => level === row.level)) &&
    (query.source === undefined || row.source === query.source)
  )
}

const SEVERITY: readonly EventLevel[] = ['trace', 'debug', 'info', 'warn', 'error', 'fatal']

function kept(level: LogLevel, event: ClientEvent): boolean {
  return level !== 'off' && SEVERITY.indexOf(event.level) >= SEVERITY.indexOf(level)
}

export function createLogs() {
  const levels: Levels = {engine: 'off', widget: 'off', dropped: 0}
  const changes = channel<Levels>()
  const inserted = channel<LogEvent>()
  const rows: LogEvent[] = []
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
    write: (input: {events: readonly ClientEvent[]}) => {
      const stored = input.events.filter((event) => kept(levels.widget, event)).map(storedRow)
      rows.push(...stored)
      stored.forEach((row) => inserted.push(row))
      return {ok: true as const}
    },
    query: (input: Query) => ({
      level: levels.engine,
      events: rows
        .filter(matcher(environment, input))
        .toSorted((left, right) => right.timestamp.localeCompare(left.timestamp))
        .slice(0, input.limit),
      groups: [],
      next: null,
    }),
    attributes: (input: AttributesQuery) => attributes(environment, rows, input),
    tail: async function* (input: TailQuery, call: Call) {
      for await (const row of inserted.read(call.signal)) if (tailMatches(row, input)) yield row
    },
    cleanup: () => ({result: 'success' as const, deleted: 0}),
  }
}
