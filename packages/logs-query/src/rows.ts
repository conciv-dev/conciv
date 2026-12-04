import {LogField, type LogEvent, type LogGroup, type LogsQuery, type RowField} from '@conciv/protocol'
import {LOG_FIELDS} from './where.js'

export type StoredLogEvent = Omit<LogEvent, 'data'> & {readonly data: string | null}

export type KeyValue = LogGroup['keys'][string]

export type GroupCount = {readonly keys: readonly KeyValue[]; readonly bucket: string | null; readonly count: number}

export type ValueCount = {readonly value: KeyValue; readonly count: number}

export type GroupRequest = Pick<LogsQuery, 'groupBy' | 'bucket' | 'order' | 'limit'>

export const SCAN_CAP = 200_000

export const ATTRIBUTE_FIELDS: readonly string[] = LOG_FIELDS.filter(
  (field) => field !== 'id' && field !== 'timestamp' && field !== 'data',
)

const BUCKET_MS = {'1m': 60_000, '5m': 300_000, '1h': 3_600_000, '1d': 86_400_000}

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

type JsonObject = NonNullable<LogEvent['data']>

function isJsonObject(value: unknown): value is JsonObject {
  return isRecord(value)
}

export function parseData(text: unknown): JsonObject {
  if (typeof text !== 'string') return {}
  try {
    const parsed: unknown = JSON.parse(text)
    return isJsonObject(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

export function toLogEvent(row: StoredLogEvent): LogEvent {
  return {...row, data: row.data === null ? null : parseData(row.data)}
}

function celValue(field: string, value: unknown): unknown {
  if (field === 'status' && typeof value === 'number' && Number.isInteger(value)) return BigInt(value)
  return value
}

export function toRecord(row: Readonly<Record<string, unknown>>, readData: boolean): Record<string, unknown> {
  const present = LOG_FIELDS.flatMap((field) => {
    const value = row[field]
    if (field === 'data' || value === null || value === undefined) return []
    return [[field, celValue(field, value)] as const]
  })
  return {...Object.fromEntries(present), data: readData ? parseData(row['data']) : {}}
}

function lowerAscii(text: string): string {
  return text.replaceAll(/[A-Z]/g, (letter) => letter.toLowerCase())
}

function textValues(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(textValues)
  if (isRecord(value)) return Object.values(value).flatMap(textValues)
  return []
}

export function matchesText(row: Pick<StoredLogEvent, 'message' | 'data'>, text: string | undefined): boolean {
  if (text === undefined) return true
  const wanted = lowerAscii(text)
  const values = [...(row.message === null ? [] : [row.message]), ...textValues(parseData(row.data))]
  return values.some((value) => lowerAscii(value).includes(wanted))
}

export function keyValue(value: unknown): KeyValue {
  if (typeof value === 'string' || typeof value === 'boolean') return value
  if (typeof value === 'number') return value
  if (typeof value === 'bigint') return Number(value)
  if (value === null || value === undefined) return null
  return JSON.stringify(value)
}

export function dataPath(key: string): string | undefined {
  return key.startsWith('data.') ? `$.${key.slice('data.'.length)}` : undefined
}

export function readKey(record: Readonly<Record<string, unknown>>, key: string): KeyValue {
  const [field = '', ...path] = key.split('.')
  const value = path.reduce<unknown>(
    (reached, segment) => (isRecord(reached) && Object.hasOwn(reached, segment) ? reached[segment] : undefined),
    record[field],
  )
  return keyValue(value)
}

export function refuseKeys(keys: readonly string[]): string | undefined {
  const refused = keys.find((key) => {
    const [field = '', ...path] = key.split('.')
    if (!LOG_FIELDS.includes(field)) return true
    return field === 'data' ? path.length === 0 : path.length > 0
  })
  if (refused === undefined) return undefined
  return `Unknown key "${refused}" in the logs query. Use a field (${LOG_FIELDS.filter((field) => field !== 'data').join(', ')}) or a data path such as data.kind`
}

export function bucketStart(timestamp: string, bucket: LogsQuery['bucket']): string | null {
  if (bucket === undefined) return null
  const time = Date.parse(timestamp)
  if (Number.isNaN(time)) return null
  const size = BUCKET_MS[bucket]
  return new Date(Math.floor(time / size) * size).toISOString()
}

export function bucketSize(bucket: NonNullable<LogsQuery['bucket']>): number {
  return BUCKET_MS[bucket]
}

function codePoint(unit: number): number {
  if (unit >= 0xd800 && unit < 0xe000) return unit + 0x2000
  return unit >= 0xe000 ? unit - 0x800 : unit
}

function compareText(left: string, right: string): number {
  const length = Math.min(left.length, right.length)
  for (let index = 0; index < length; index++) {
    const difference = codePoint(left.charCodeAt(index)) - codePoint(right.charCodeAt(index))
    if (difference !== 0) return difference
  }
  return left.length - right.length
}

function rank(value: KeyValue): number {
  if (value === null) return 0
  if (typeof value === 'boolean') return 1
  return typeof value === 'number' ? 2 : 3
}

export function compareValues(left: KeyValue, right: KeyValue): number {
  const ranked = rank(left) - rank(right)
  if (ranked !== 0) return ranked
  if (typeof left === 'string' && typeof right === 'string') return compareText(left, right)
  return Number(left) - Number(right)
}

function compareKeys(left: readonly KeyValue[], right: readonly KeyValue[]): number {
  return left.reduce<number>((found, value, index) => found || compareValues(value, right[index] ?? null), 0)
}

export function sortValue(row: StoredLogEvent, by: RowField): string | number | null {
  return row[by]
}

export function compareRows(
  order: LogsQuery['order'],
): (left: Readonly<Record<string, unknown>>, right: Readonly<Record<string, unknown>>) => number {
  const by = order?.by ?? 'timestamp'
  const sign = (order?.dir ?? 'desc') === 'desc' ? -1 : 1
  return (left, right) =>
    sign *
    (compareValues(keyValue(left[by]), keyValue(right[by])) ||
      compareValues(keyValue(left['id']), keyValue(right['id'])))
}

function defaultOrder(left: GroupCount, right: GroupCount): number {
  return compareValues(left.bucket, right.bucket) || right.count - left.count || compareKeys(left.keys, right.keys)
}

function groupOrder(query: GroupRequest): (left: GroupCount, right: GroupCount) => number {
  const order = query.order
  if (order === undefined) return defaultOrder
  const sign = order.dir === 'desc' ? -1 : 1
  const index = (query.groupBy ?? []).indexOf(order.by)
  const read = (group: GroupCount): KeyValue => {
    if (order.by === 'count') return group.count
    return index >= 0 ? (group.keys[index] ?? null) : group.bucket
  }
  return (left, right) => sign * compareValues(read(left), read(right)) || defaultOrder(left, right)
}

function merge<Entry>(
  entries: readonly Entry[],
  key: (entry: Entry) => string,
  add: (into: Entry, entry: Entry) => Entry,
): Entry[] {
  const merged = entries.reduce((found, entry) => {
    const name = key(entry)
    const before = found.get(name)
    return found.set(name, before === undefined ? entry : add(before, entry))
  }, new Map<string, Entry>())
  return [...merged.values()]
}

export function orderGroups(counts: readonly GroupCount[], query: GroupRequest): GroupCount[] {
  return merge(
    counts.filter((group) => !group.keys.includes(null)),
    (group) => JSON.stringify([group.keys, group.bucket]),
    (into, group) => ({...into, count: into.count + group.count}),
  )
    .toSorted(groupOrder(query))
    .slice(0, query.limit)
}

export function finishGroups(counts: readonly GroupCount[], query: GroupRequest): LogGroup[] {
  const groupBy = query.groupBy ?? []
  return orderGroups(counts, query).map((group) => ({
    keys: Object.fromEntries(groupBy.map((key, index) => [key, group.keys[index] ?? null])),
    bucket: group.bucket,
    count: group.count,
  }))
}

export function rankCounts(counts: readonly ValueCount[], limit: number): ValueCount[] {
  return merge(
    counts.filter((entry) => entry.value !== null),
    (entry) => JSON.stringify(entry.value),
    (into, entry) => ({...into, count: into.count + entry.count}),
  )
    .toSorted((left, right) => right.count - left.count || compareValues(left.value, right.value))
    .slice(0, limit)
}

export function presentKeys(record: Readonly<Record<string, unknown>>): string[] {
  const data = isRecord(record['data']) ? record['data'] : {}
  return [
    ...ATTRIBUTE_FIELDS.filter((field) => record[field] !== undefined),
    ...Object.entries(data).flatMap(([key, value]) => (value !== null && isDataKey(key) ? [`data.${key}`] : [])),
  ]
}

export function isDataKey(key: string): boolean {
  return IDENTIFIER.test(key) && LogField.safeParse(`data.${key}`).success
}

export type KeyCount = {readonly key: readonly KeyValue[]; readonly count: number}

export type ReadKeys = (record: Readonly<Record<string, unknown>>) => readonly (readonly KeyValue[])[]

export function countKeys(
  counts: Map<string, KeyCount>,
  keys: readonly (readonly KeyValue[])[],
): Map<string, KeyCount> {
  return keys.reduce((found, key) => {
    const name = JSON.stringify(key)
    return found.set(name, {key, count: (found.get(name)?.count ?? 0) + 1})
  }, counts)
}

export function tally(records: readonly Readonly<Record<string, unknown>>[], readKeys: ReadKeys): KeyCount[] {
  return [
    ...records.reduce((counts, record) => countKeys(counts, readKeys(record)), new Map<string, KeyCount>()).values(),
  ]
}

function keyRoots(keys: readonly string[]): string[] {
  return keys.map((key) => key.split('.')[0] ?? key)
}

export function groupFields(query: Pick<LogsQuery, 'groupBy'>): string[] {
  return [...keyRoots(query.groupBy ?? []), 'timestamp']
}

export function groupKeys(query: Pick<LogsQuery, 'groupBy' | 'bucket'>): ReadKeys {
  const groupBy = query.groupBy ?? []
  return (record) => [
    [bucketStart(String(record['timestamp']), query.bucket), ...groupBy.map((key) => readKey(record, key))],
  ]
}

export function toGroupCounts(counts: readonly KeyCount[]): GroupCount[] {
  return counts.map(({key: [bucket = null, ...keys], count}) => ({
    keys,
    bucket: typeof bucket === 'string' ? bucket : null,
    count,
  }))
}

export function attributeFields(key: string | undefined): string[] {
  return key === undefined ? [...ATTRIBUTE_FIELDS, 'data'] : keyRoots([key])
}

export function attributeKeys(key: string | undefined): ReadKeys {
  return (record) => (key === undefined ? presentKeys(record).map((present) => [present]) : [[readKey(record, key)]])
}

export function toValueCounts(counts: readonly KeyCount[]): ValueCount[] {
  return counts.map(({key: [value = null], count}) => ({value, count}))
}
