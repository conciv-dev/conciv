import type {Environment} from '@marcbachmann/cel-js'
import {Result} from 'effect'
import type {LogLevel} from '@conciv/types/config-types'
import {contractError, engineContractErrors, type LogGroup, type LogsQuery} from '@conciv/protocol'
import {engineErrors} from '@conciv/errors'
import {
  logsWhereError,
  makeWhereEnvironment,
  parseWhere,
  validateWhere,
  type WhereComparison,
  type WhereCondition,
  type WhereLiteral,
  type WhereOperand,
} from '@conciv/protocol/log-where'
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

type Query = Pick<LogsQuery, 'since' | 'until' | 'text' | 'where'>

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

const FUTURE_LEEWAY_MS = 60_000

function storedTimestamp(timestamp: string, now: number): string {
  const time = Date.parse(timestamp)
  return Number.isNaN(time) || time > now + FUTURE_LEEWAY_MS
    ? new Date(now).toISOString()
    : new Date(time).toISOString()
}

function storedRow(event: ClientEvent): LogEvent {
  const {message, sessionId, error, ...data} = event.fields
  return {
    id: crypto.randomUUID(),
    timestamp: storedTimestamp(event.timestamp, Date.now()),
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
  if (text === undefined) return true
  const wanted = text.toLowerCase()
  return [row.message, row.data].some((field) => field?.toLowerCase().includes(wanted) === true)
}

function isColumn(row: LogEvent, field: string): field is keyof LogEvent {
  return Object.hasOwn(row, field)
}

function readField(row: LogEvent, field: string): unknown {
  if (isColumn(row, field)) return row[field]
  const data: unknown = row.data === null ? null : JSON.parse(row.data)
  if (typeof data === 'object' && data !== null && Object.hasOwn(data, field)) return Reflect.get(data, field)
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

type StoredValue = string | number | null

function storedValue(value: unknown): StoredValue {
  if (typeof value === 'string' || typeof value === 'number') return value
  if (typeof value === 'boolean') return value ? 1 : 0
  return value === null || value === undefined ? null : JSON.stringify(value)
}

function dataPath(path: readonly string[]): readonly string[] {
  return path[0] === 'data' && path.length > 1 ? path.slice(1) : path
}

function readPath(row: LogEvent, path: readonly string[]): {found: boolean; value: unknown} {
  const [only, ...rest] = path
  if (only !== undefined && rest.length === 0 && isColumn(row, only))
    return {found: row[only] !== null, value: row[only]}
  const data: unknown = row.data === null ? null : JSON.parse(row.data)
  return dataPath(path).reduce<{found: boolean; value: unknown}>(
    (reached, key) =>
      reached.found && typeof reached.value === 'object' && reached.value !== null && Object.hasOwn(reached.value, key)
        ? {found: true, value: Reflect.get(reached.value, key)}
        : {found: false, value: null},
    {found: true, value: data},
  )
}

function readOperand(row: LogEvent, operand: WhereOperand): StoredValue {
  return operand.kind === 'value' ? storedValue(operand.value) : storedValue(readPath(row, operand.path).value)
}

function sqlOrder(left: string | number, right: string | number): number {
  if (typeof left !== typeof right) return typeof left === 'number' ? -1 : 1
  if (left === right) return 0
  return left < right ? -1 : 1
}

const COMPARED: Record<WhereComparison, (order: number) => boolean> = {
  '==': (order) => order === 0,
  '!=': (order) => order !== 0,
  '<': (order) => order < 0,
  '<=': (order) => order <= 0,
  '>': (order) => order > 0,
  '>=': (order) => order >= 0,
}

function textHolds(method: 'startsWith' | 'endsWith' | 'contains', value: StoredValue, text: string): boolean {
  if (value === null) return false
  const target = String(value).toLowerCase()
  const wanted = text.toLowerCase()
  if (method === 'startsWith') return target.startsWith(wanted)
  if (method === 'endsWith') return target.endsWith(wanted)
  return target.includes(wanted)
}

function holds(condition: WhereCondition, row: LogEvent): boolean {
  switch (condition.kind) {
    case 'constant':
      return condition.value
    case 'and':
      return holds(condition.left, row) && holds(condition.right, row)
    case 'or':
      return holds(condition.left, row) || holds(condition.right, row)
    case 'not':
      return !holds(condition.inner, row)
    case 'compare': {
      const left = readOperand(row, condition.left)
      const right = readOperand(row, condition.right)
      return left !== null && right !== null && COMPARED[condition.op](sqlOrder(left, right))
    }
    case 'null':
      return (readOperand(row, condition.operand) !== null) === condition.present
    case 'in': {
      const value = readOperand(row, condition.target)
      return value !== null && condition.values.some((literal: WhereLiteral) => storedValue(literal) === value)
    }
    case 'text':
      return textHolds(condition.method, readOperand(row, condition.target), condition.text)
    case 'has':
      return readPath(row, condition.path).found
  }
}

function readWhere(environment: Environment, where: string | undefined): WhereCondition | undefined {
  if (where === undefined || where.trim().length === 0) return undefined
  const checked = Result.flatMap(parseWhere(environment, where), (program) => validateWhere(program.ast))
  if (Result.isFailure(checked))
    throw contractError(logsWhereError(checked.failure), engineContractErrors('LOGS_WHERE'))
  return checked.success
}

function matcher(environment: Environment, query: Query): (row: LogEvent) => boolean {
  const condition = readWhere(environment, query.where)
  return (row) => inRange(row, query) && hasText(row, query.text) && (condition === undefined || holds(condition, row))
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

function readSort(row: LogEvent, input: LogsQuery): StoredValue {
  const by = input.order?.by ?? 'timestamp'
  return storedValue(readField(row, by.startsWith('measure:') ? 'timestamp' : by))
}

function storedOrder(left: StoredValue, right: StoredValue): number {
  if (left === null || right === null) return Number(right === null) - Number(left === null)
  return sqlOrder(left, right)
}

function rowOrder(input: LogsQuery): (left: LogEvent, right: LogEvent) => number {
  const sign = (input.order?.dir ?? 'desc') === 'desc' ? -1 : 1
  return (left, right) =>
    sign * (storedOrder(readSort(left, input), readSort(right, input)) || sqlOrder(left.id, right.id))
}

function pageRows(environment: Environment, rows: readonly LogEvent[], input: LogsQuery) {
  const order = rowOrder(input)
  const cursor = input.cursor === undefined ? undefined : rows.find((row) => row.id === input.cursor)
  if (input.cursor !== undefined && cursor === undefined)
    throw contractError(
      engineErrors.BAD_REQUEST({message: 'the logs cursor names no stored row; query again from the first page'}),
      engineContractErrors('BAD_REQUEST'),
    )
  const found = rows
    .filter(matcher(environment, input))
    .filter((row) => cursor === undefined || order(row, cursor) > 0)
    .toSorted(order)
  const events = found.slice(0, input.limit)
  const last = events.at(-1)
  return {events, groups: [], next: found.length > input.limit && last !== undefined ? last.id : null}
}

type Measure = NonNullable<LogsQuery['measures']>[number]

const BUCKET_MS = {'1m': 60_000, '5m': 300_000, '1h': 3_600_000, '1d': 86_400_000}

const HAVING: Record<NonNullable<LogsQuery['having']>[number]['op'], (order: number) => boolean> = {
  '=': (order) => order === 0,
  '!=': (order) => order !== 0,
  '<': (order) => order < 0,
  '<=': (order) => order <= 0,
  '>': (order) => order > 0,
  '>=': (order) => order >= 0,
}

function bucketTime(row: LogEvent, input: LogsQuery): string | null {
  if (input.bucket === undefined) return null
  const time = Date.parse(row.timestamp)
  if (Number.isNaN(time)) return null
  const size = BUCKET_MS[input.bucket]
  return new Date(Math.floor(time / size) * size).toISOString()
}

function measured(row: LogEvent, measure: Measure): StoredValue {
  return measure.field === undefined ? 1 : storedValue(readField(row, measure.field))
}

function total(numbers: readonly number[]): number {
  return numbers.reduce((sum, value) => sum + value, 0)
}

function percentile(rank: number): (values: readonly StoredValue[], numbers: readonly number[]) => number | null {
  return (values, numbers) => numbers[Math.floor((values.length * rank + 99) / 100) - 1] ?? null
}

const AGGREGATES: Record<Measure['fn'], (values: readonly StoredValue[], numbers: readonly number[]) => number | null> =
  {
    count: (values) => values.length,
    count_unique: (values) => new Set(values).size,
    sum: (_, numbers) => (numbers.length === 0 ? null : total(numbers)),
    avg: (_, numbers) => (numbers.length === 0 ? null : total(numbers) / numbers.length),
    min: (_, numbers) => numbers.at(0) ?? null,
    max: (_, numbers) => numbers.at(-1) ?? null,
    median: percentile(50),
    p75: percentile(75),
    p95: percentile(95),
    p99: percentile(99),
  }

function aggregate(rows: readonly LogEvent[], measure: Measure): number | null {
  const values = rows.map((row) => measured(row, measure)).filter((value) => value !== null)
  const numbers = values.filter((value) => typeof value === 'number').toSorted((left, right) => left - right)
  return AGGREGATES[measure.fn](values, numbers)
}

type Folded = {row: LogEvent; keys: StoredValue[]; bucket: string | null; other: boolean}

function topKeys(found: readonly LogEvent[], input: LogsQuery, measures: readonly Measure[]): Set<string> | undefined {
  const [first] = measures
  if (input.topN === undefined || first === undefined || (input.groupBy ?? []).length === 0) return undefined
  const byKeys = Map.groupBy(found, (row) => JSON.stringify(groupKeys(row, input)))
  const ranked = [...byKeys]
    .map(([key, rows]) => ({key, value: aggregate(rows, first)}))
    .toSorted((left, right) => storedOrder(right.value, left.value))
  return new Set(ranked.slice(0, input.topN).map(({key}) => key))
}

function groupKeys(row: LogEvent, input: LogsQuery): StoredValue[] {
  return (input.groupBy ?? []).map((field) => storedValue(readField(row, field)))
}

function fold(row: LogEvent, input: LogsQuery, top: Set<string> | undefined): Folded {
  const keys = groupKeys(row, input)
  const other = top !== undefined && !top.has(JSON.stringify(keys))
  return {row, keys: other ? keys.map(() => null) : keys, bucket: bucketTime(row, input), other}
}

function groupOrder(input: LogsQuery): (left: LogGroup, right: LogGroup) => number {
  const order = input.order
  if (order === undefined)
    return (left, right) =>
      storedOrder(left.bucket, right.bucket) || storedOrder(right.values[0] ?? null, left.values[0] ?? null)
  const sign = order.dir === 'desc' ? -1 : 1
  const read = (group: LogGroup): StoredValue => {
    if (order.by.startsWith('measure:')) return group.values[Number(order.by.slice('measure:'.length))] ?? null
    return (input.groupBy ?? []).includes(order.by) ? (group.keys[order.by] ?? null) : group.bucket
  }
  return (left, right) => sign * storedOrder(read(left), read(right))
}

function groupRows(environment: Environment, rows: readonly LogEvent[], input: LogsQuery) {
  const measures = input.measures ?? []
  const found = rows.filter(matcher(environment, input))
  const top = topKeys(found, input, measures)
  const folded = Map.groupBy(
    found.map((row) => fold(row, input, top)),
    (entry) => JSON.stringify([entry.keys, entry.bucket, entry.other]),
  )
  const groups = [...folded.values()].flatMap((entries): LogGroup[] => {
    const [first] = entries
    if (first === undefined) return []
    const values = measures.map((measure) =>
      aggregate(
        entries.map((entry) => entry.row),
        measure,
      ),
    )
    const passes = (input.having ?? []).every((condition) => {
      const value = values[condition.measure] ?? null
      return value !== null && HAVING[condition.op](value - condition.value)
    })
    if (!passes) return []
    const keys = Object.fromEntries((input.groupBy ?? []).map((field, index) => [field, first.keys[index] ?? null]))
    return [{keys, bucket: first.bucket, values, other: first.other}]
  })
  return {events: [], groups: groups.toSorted(groupOrder(input)).slice(0, input.limit), next: null}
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
  const levels: Levels = {engine: 'error', widget: 'error', dropped: 0}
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
    query: (input: LogsQuery) => ({
      level: levels.engine,
      ...((input.measures?.length ?? 0) > 0 ? groupRows(environment, rows, input) : pageRows(environment, rows, input)),
    }),
    attributes: (input: AttributesQuery) => attributes(environment, rows, input),
    tail: async function* (input: TailQuery, call: Call) {
      for await (const row of inserted.read(call.signal)) if (tailMatches(row, input)) yield row
    },
    cleanup: () => ({result: 'success' as const, deleted: 0}),
  }
}
