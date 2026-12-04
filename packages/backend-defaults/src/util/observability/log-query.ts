import {and, asc, desc, eq, gt, gte, inArray, lt, lte, sql, type SQL} from 'drizzle-orm'
import type {SQLiteColumn} from 'drizzle-orm/sqlite-core'
import {Effect} from 'effect'
import {z} from 'zod'
import type {LogsQuery} from '@conciv/protocol'
import type {PushedColumn} from '@internal/logs-query/where'
import {
  ATTRIBUTE_FIELDS,
  bucketSize,
  dataPath,
  isDataKey,
  keyValue,
  type GroupCount,
  type StoredLogEvent,
  type ValueCount,
} from '@internal/logs-query/rows'
import * as LogRows from '@internal/logs-query/log-rows'
import type {ConcivDb} from '../../db/connection.js'
import {logEvents} from '../../db/schema.js'

const COLUMNS: Readonly<Record<string, SQLiteColumn>> = {
  id: logEvents.id,
  timestamp: logEvents.timestamp,
  level: logEvents.level,
  service: logEvents.service,
  environment: logEvents.environment,
  message: logEvents.message,
  method: logEvents.method,
  path: logEvents.path,
  status: logEvents.status,
  durationMs: logEvents.durationMs,
  requestId: logEvents.requestId,
  source: logEvents.source,
  sessionId: logEvents.sessionId,
  error: logEvents.error,
  data: logEvents.data,
}

const PUSHED: Readonly<Record<PushedColumn, SQLiteColumn>> = {
  level: logEvents.level,
  service: logEvents.service,
  source: logEvents.source,
  sessionId: logEvents.sessionId,
  status: logEvents.status,
}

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

function keySql(key: string): SQL {
  const path = dataPath(key)
  return path === undefined ? sql`${columnFor(key)}` : sql`${logEvents.data} -> ${path}`
}

function bucketSql(bucket: LogsQuery['bucket']): SQL {
  if (bucket === undefined) return sql`null`
  const size = bucketSize(bucket)
  const time = sql`cast(round(unixepoch(${logEvents.timestamp}, 'subsec') * 1000) as integer)`
  return sql`${time} - (${time} % ${size} + ${size}) % ${size}`
}

function presentSql(key: string): SQL {
  const path = dataPath(key)
  if (path === undefined) return sql`${columnFor(key)} is not null`
  return sql`coalesce(json_type(${logEvents.data}, ${path}), 'null') != 'null'`
}

function keyOrderSql(key: string, direction: SortDirection): SQL[] {
  const path = dataPath(key)
  const order = sql.raw(direction)
  if (path === undefined) return [sql`${columnFor(key)} ${order}`]
  return [
    sql`case json_type(${logEvents.data}, ${path}) when 'true' then 1 when 'false' then 1 when 'integer' then 2 when 'real' then 2 else 3 end ${order}`,
    sql`${logEvents.data} ->> ${path} ${order}`,
  ]
}

function groupOrderSql(input: LogRows.GroupRequest): SQL[] {
  const groupBy = input.groupBy ?? []
  const defaults = [sql`b asc`, sql`n desc`, ...groupBy.flatMap((key) => keyOrderSql(key, 'asc'))]
  const order = input.order
  if (order === undefined) return defaults
  if (order.by === 'count') return [sql`n ${sql.raw(order.dir)}`, ...defaults]
  if (groupBy.includes(order.by)) return [...keyOrderSql(order.by, order.dir), ...defaults]
  return [sql`b ${sql.raw(order.dir)}`, ...defaults]
}

function alias(index: number): SQL {
  return sql.raw(`k${index}`)
}

function whereSql(narrowed: SQL | undefined, extra?: SQL): SQL {
  const condition = and(narrowed, extra)
  return condition === undefined ? sql`` : sql`where ${condition}`
}

function groupsSql(input: LogRows.GroupRequest, narrowed: SQL | undefined): SQL {
  const groupBy = input.groupBy ?? []
  const keys = groupBy.map((key, index) => sql`${keySql(key)} as ${alias(index)}`)
  const names = [...groupBy.map((_, index) => alias(index)), sql.raw('b')]
  const present = and(...groupBy.map(presentSql))
  return sql`select ${sql.join([...keys, sql`${bucketSql(input.bucket)} as b`], sql`, `)}, count(*) as n from ${logEvents} ${whereSql(narrowed, present)} group by ${sql.join(names, sql`, `)} order by ${sql.join(groupOrderSql(input), sql`, `)} limit ${input.limit}`
}

function storedValue(stored: unknown, key: string): unknown {
  if (dataPath(key) === undefined || typeof stored !== 'string') return stored
  const parsed: unknown = JSON.parse(stored)
  return parsed
}

const CountedSchema = z.record(z.string(), z.unknown())

const CountSchema = z.number()

function readGroupCounts(rows: readonly unknown[], input: LogRows.GroupRequest): GroupCount[] {
  return rows.map((row) => {
    const fields = CountedSchema.parse(row)
    const bucket = fields['b']
    return {
      keys: (input.groupBy ?? []).map((key, index) => keyValue(storedValue(fields[`k${index}`], key))),
      bucket: typeof bucket === 'number' ? new Date(bucket).toISOString() : null,
      count: CountSchema.parse(fields['n']),
    }
  })
}

function fieldCountsSql(narrowed: SQL | undefined): SQL {
  const counts = ATTRIBUTE_FIELDS.map((field) => sql`count(${columnFor(field)}) as ${sql.raw(field)}`)
  return sql`select ${sql.join(counts, sql`, `)} from ${logEvents} ${whereSql(narrowed)}`
}

function dataKeyCountsSql(narrowed: SQL | undefined): SQL {
  return sql`select entry.key as value, count(*) as n from ${logEvents}, json_each(${logEvents.data}) as entry ${whereSql(narrowed, sql`entry.type != 'null'`)} group by entry.key`
}

function valueCountsSql(narrowed: SQL | undefined, key: string, limit: number): SQL {
  return sql`select ${keySql(key)} as value, count(*) as n from ${logEvents} ${whereSql(narrowed, presentSql(key))} group by 1 order by n desc, ${sql.join(keyOrderSql(key, 'asc'), sql`, `)} limit ${limit}`
}

function readFieldCounts(rows: readonly unknown[]): ValueCount[] {
  const [first] = rows
  const fields = CountedSchema.parse(first ?? {})
  return ATTRIBUTE_FIELDS.map((field) => ({value: field, count: CountSchema.catch(0).parse(fields[field])})).filter(
    (entry) => entry.count > 0,
  )
}

function readDataKeyCounts(rows: readonly unknown[]): ValueCount[] {
  return rows.flatMap((row) => {
    const fields = CountedSchema.parse(row)
    const key = fields['value']
    return typeof key === 'string' && isDataKey(key)
      ? [{value: `data.${key}`, count: CountSchema.parse(fields['n'])}]
      : []
  })
}

function readValueCounts(rows: readonly unknown[], key: string): ValueCount[] {
  return rows.map((row) => {
    const fields = CountedSchema.parse(row)
    return {value: keyValue(storedValue(fields['value'], key)), count: CountSchema.parse(fields['n'])}
  })
}

function countSql(narrowed: SQL | undefined): SQL {
  return sql`select count(*) as n from ${logEvents} ${whereSql(narrowed)}`
}

function readCount(rows: readonly unknown[]): number {
  const [first] = rows
  return CountSchema.parse(CountedSchema.parse(first ?? {})['n'])
}

function selectedColumns(fields: Iterable<string>): Record<string, SQLiteColumn> {
  return Object.fromEntries(
    [...fields].flatMap((field) => (COLUMNS[field] === undefined ? [] : [[field, columnFor(field)]])),
  )
}

export function insertRows(db: ConcivDb, rows: readonly StoredLogEvent[]) {
  return db.insert(logEvents).values([...rows])
}

export function logRows(db: ConcivDb): LogRows.Interface {
  const all = (query: SQL) => db.all(query).pipe(Effect.orDie)
  return LogRows.Service.of({
    count: (narrow) => all(countSql(narrowSql(narrow))).pipe(Effect.map(readCount)),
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
      all(groupsSql(request, narrowSql(narrow))).pipe(Effect.map((rows) => readGroupCounts(rows, request))),
    keyCounts: (narrow) =>
      Effect.all([all(fieldCountsSql(narrowSql(narrow))), all(dataKeyCountsSql(narrowSql(narrow)))]).pipe(
        Effect.map(([fields, keys]) => [...readFieldCounts(fields), ...readDataKeyCounts(keys)]),
      ),
    valueCounts: (narrow, key, limit) =>
      all(valueCountsSql(narrowSql(narrow), key, limit)).pipe(Effect.map((rows) => readValueCounts(rows, key))),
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
