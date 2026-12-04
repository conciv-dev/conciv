import {and, asc, count, desc, eq, getTableColumns, gt, gte, inArray, lt, lte, sql, type SQL} from 'drizzle-orm'
import type {SQLiteColumn} from 'drizzle-orm/sqlite-core'
import {Effect} from 'effect'
import {omit, pick} from 'es-toolkit'
import type {LogsQuery} from '@conciv/protocol'
import {PUSHED_COLUMNS, type PushedColumn} from '@internal/logs-query/where'
import {
  ATTRIBUTE_FIELDS,
  bucketSize,
  dataPath,
  isDataKey,
  keyValue,
  type GroupCount,
  type GroupRequest,
  type StoredLogEvent,
  type ValueCount,
} from '@internal/logs-query/rows'
import * as LogRows from '@internal/logs-query/log-rows'
import type {ConcivDb} from '../../db/connection.js'
import {logEvents} from '../../db/schema.js'

const COLUMNS: Readonly<Record<string, SQLiteColumn>> = omit(getTableColumns(logEvents), ['createdAt'])

const PUSHED: Readonly<Record<PushedColumn, SQLiteColumn>> = pick(getTableColumns(logEvents), PUSHED_COLUMNS)

function escapeLike(text: string): string {
  return text.replaceAll(/[\\%_]/g, (match) => `\\${match}`)
}

function textSql(text: string): SQL {
  const pattern = `%${escapeLike(text)}%`
  return sql`(${logEvents.message} like ${pattern} escape '\\' or exists (select 1 from json_tree(${logEvents.data}) as leaf where leaf.type = 'text' and leaf.value like ${pattern} escape '\\'))`
}

function narrowSql(narrow: LogRows.Narrow): SQL | undefined {
  return and(
    narrow.since === undefined ? undefined : gte(logEvents.timestamp, narrow.since),
    narrow.until === undefined ? undefined : lte(logEvents.timestamp, narrow.until),
    narrow.text === undefined ? undefined : textSql(narrow.text),
    ...narrow.pushed.map((condition) => inArray(PUSHED[condition.column], [...condition.values])),
  )
}

function columnFor(field: string): SQLiteColumn {
  return COLUMNS[field] ?? logEvents.timestamp
}

type SortDirection = LogRows.RowOrder['dir']

function afterCursor(sort: SQLiteColumn, direction: SortDirection, cursor: LogRows.Cursor): SQL {
  const {value, id} = cursor
  if (direction === 'desc' && value === null) return sql`(${sort} is null and ${logEvents.id} < ${id})`
  if (direction === 'desc')
    return sql`(${sort} < ${value} or (${sort} = ${value} and ${logEvents.id} < ${id}) or ${sort} is null)`
  if (value === null) return sql`((${sort} is null and ${logEvents.id} > ${id}) or ${sort} is not null)`
  return sql`(${sort} > ${value} or (${sort} = ${value} and ${logEvents.id} > ${id}))`
}

function orderSql(sort: SQLiteColumn, direction: SortDirection): SQL[] {
  const order = direction === 'desc' ? desc : asc
  return [order(sort), order(logEvents.id)]
}

type StoredKey = string | number | null

type GroupRow = {
  readonly k0: StoredKey
  readonly k1: StoredKey
  readonly k2: StoredKey
  readonly b: number | null
  readonly n: number
}

function keySql(key: string): SQL<StoredKey> {
  const path = dataPath(key)
  return path === undefined ? sql<StoredKey>`${columnFor(key)}` : sql<StoredKey>`${logEvents.data} -> ${path}`
}

function slotSql(groupBy: readonly string[], index: number): SQL<StoredKey> {
  const key = groupBy[index]
  return key === undefined ? sql<null>`null` : keySql(key)
}

function bucketSql(bucket: LogsQuery['bucket']): SQL<number | null> {
  if (bucket === undefined) return sql<null>`null`
  const size = bucketSize(bucket)
  const time = sql`cast(round(unixepoch(${logEvents.timestamp}, 'subsec') * 1000) as integer)`
  return sql<number>`${time} - (${time} % ${size} + ${size}) % ${size}`
}

function presentSql(key: string): SQL {
  const path = dataPath(key)
  if (path === undefined) return sql`${columnFor(key)} is not null`
  return sql`coalesce(json_type(${logEvents.data}, ${path}), 'null') not in ('null', 'object', 'array')`
}

function keyOrderSql(key: string, direction: SortDirection): SQL[] {
  const path = dataPath(key)
  const order = direction === 'desc' ? desc : asc
  if (path === undefined) return [order(columnFor(key))]
  return [
    order(
      sql`case json_type(${logEvents.data}, ${path}) when 'true' then 1 when 'false' then 1 when 'integer' then 2 when 'real' then 2 else 3 end`,
    ),
    order(sql`${logEvents.data} ->> ${path}`),
  ]
}

function groupOrderSql(input: GroupRequest, bucket: SQL, counted: SQL): SQL[] {
  const groupBy = input.groupBy ?? []
  const defaults = [asc(bucket), desc(counted), ...groupBy.flatMap((key) => keyOrderSql(key, 'asc'))]
  const order = input.order
  if (order === undefined) return defaults
  const direction = order.dir === 'desc' ? desc : asc
  if (order.by === 'count') return [direction(counted), ...defaults]
  if (groupBy.includes(order.by)) return [...keyOrderSql(order.by, order.dir), ...defaults]
  return [direction(bucket), ...defaults]
}

function storedValue(stored: StoredKey, key: string): unknown {
  if (dataPath(key) === undefined || typeof stored !== 'string') return stored
  const parsed: unknown = JSON.parse(stored)
  return parsed
}

function readGroupCounts(rows: readonly GroupRow[], input: GroupRequest): GroupCount[] {
  return rows.map((row) => {
    const slots = [row.k0, row.k1, row.k2]
    return {
      keys: (input.groupBy ?? []).map((key, index) => keyValue(storedValue(slots[index] ?? null, key))),
      bucket: row.b === null ? null : new Date(row.b).toISOString(),
      count: row.n,
    }
  })
}

function readFieldCounts(rows: readonly Readonly<Record<string, number>>[]): ValueCount[] {
  const [first] = rows
  return ATTRIBUTE_FIELDS.flatMap((field) => {
    const counted = first?.[field] ?? 0
    return counted > 0 ? [{value: field, count: counted}] : []
  })
}

function readDataKeyCounts(rows: readonly {readonly key: string | number; readonly n: number}[]): ValueCount[] {
  return rows.flatMap(({key, n}) =>
    typeof key === 'string' && isDataKey(key) ? [{value: `data.${key}`, count: n}] : [],
  )
}

function selectedColumns(fields: Iterable<string>): Record<string, SQLiteColumn> {
  return Object.fromEntries(
    [...fields].flatMap((field) => (COLUMNS[field] === undefined ? [] : [[field, columnFor(field)]])),
  )
}

export function insertRows(db: ConcivDb, rows: readonly StoredLogEvent[]) {
  return db.insert(logEvents).values([...rows])
}

function selectGroups(db: ConcivDb, narrow: LogRows.Narrow, input: GroupRequest) {
  const groupBy = input.groupBy ?? []
  const bucket = bucketSql(input.bucket)
  const counted = count()
  return db
    .select({k0: slotSql(groupBy, 0), k1: slotSql(groupBy, 1), k2: slotSql(groupBy, 2), b: bucket, n: counted})
    .from(logEvents)
    .where(and(narrowSql(narrow), ...groupBy.map(presentSql)))
    .groupBy(...groupBy.map(keySql), bucket)
    .orderBy(...groupOrderSql(input, bucket, counted))
    .limit(input.limit)
}

function selectFieldCounts(db: ConcivDb, narrow: LogRows.Narrow) {
  const counts: Record<string, SQL<number>> = Object.fromEntries(
    ATTRIBUTE_FIELDS.map((field) => [field, count(columnFor(field))]),
  )
  return db.select(counts).from(logEvents).where(narrowSql(narrow))
}

function selectDataKeyCounts(db: ConcivDb, narrow: LogRows.Narrow) {
  const key = sql<string | number>`entry.key`
  return db
    .select({key, n: count()})
    .from(sql`${logEvents}, json_each(${logEvents.data}) as entry`)
    .where(and(narrowSql(narrow), sql`entry.type != 'null'`))
    .groupBy(key)
}

function selectValueCounts(db: ConcivDb, narrow: LogRows.Narrow, key: string, limit: number) {
  const value = keySql(key)
  const counted = count()
  return db
    .select({value, n: counted})
    .from(logEvents)
    .where(and(narrowSql(narrow), presentSql(key)))
    .groupBy(value)
    .orderBy(desc(counted), ...keyOrderSql(key, 'asc'))
    .limit(limit)
}

export function logRows(db: ConcivDb): LogRows.Interface {
  return LogRows.Service.of({
    count: (narrow) =>
      db
        .select({n: count()})
        .from(logEvents)
        .where(narrowSql(narrow))
        .pipe(
          Effect.orDie,
          Effect.map(([row]) => row?.n ?? 0),
        ),
    find: (id) =>
      db
        .select()
        .from(logEvents)
        .where(eq(logEvents.id, id))
        .limit(1)
        .pipe(
          Effect.orDie,
          Effect.map(([row]) => row),
        ),
    page: (narrow, {order, after, size}) => {
      const sort = columnFor(order.by)
      return db
        .select()
        .from(logEvents)
        .where(and(narrowSql(narrow), after === undefined ? undefined : afterCursor(sort, order.dir, after)))
        .orderBy(...orderSql(sort, order.dir))
        .limit(size)
        .pipe(Effect.orDie)
    },
    scan: (narrow, {after, size, fields}) =>
      db
        .select(selectedColumns(fields))
        .from(logEvents)
        .where(and(narrowSql(narrow), gt(logEvents.id, after)))
        .orderBy(logEvents.id)
        .limit(size)
        .pipe(Effect.orDie),
    groupCounts: (narrow, request) =>
      selectGroups(db, narrow, request).pipe(
        Effect.orDie,
        Effect.map((rows) => readGroupCounts(rows, request)),
      ),
    keyCounts: (narrow) =>
      Effect.all([selectFieldCounts(db, narrow), selectDataKeyCounts(db, narrow)]).pipe(
        Effect.orDie,
        Effect.map(([fields, keys]) => [...readFieldCounts(fields), ...readDataKeyCounts(keys)]),
      ),
    valueCounts: (narrow, key, limit) =>
      selectValueCounts(db, narrow, key, limit).pipe(
        Effect.orDie,
        Effect.map((rows) => rows.map(({value, n}) => ({value: keyValue(storedValue(value, key)), count: n}))),
      ),
    insert: (rows) => insertRows(db, rows).pipe(Effect.orDie, Effect.asVoid),
    deleteBefore: (cutoff) =>
      db
        .delete(logEvents)
        .where(lt(logEvents.createdAt, cutoff))
        .returning({id: logEvents.id})
        .pipe(
          Effect.orDie,
          Effect.map((deleted) => deleted.length),
        ),
  })
}
