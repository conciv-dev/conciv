import {and, asc, desc, gte, lte, or, sql, type SQL, type SQLWrapper} from 'drizzle-orm'
import {z} from 'zod'
import type {LogGroup, LogGroupKey, LogsAttributesInput, LogsAttributesOutput, LogsQueryInput} from '@conciv/protocol'
import {logEvents} from '../../db/schema.js'

type Measure = NonNullable<LogsQueryInput['measures']>[number]

type SortDirection = 'asc' | 'desc'

const COLUMNS = {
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
  createdAt: logEvents.createdAt,
  plugin: logEvents.plugin,
  kind: logEvents.kind,
  traceId: logEvents.traceId,
}

const BUCKET_MS = {'1m': 60_000, '5m': 300_000, '1h': 3_600_000, '1d': 86_400_000}

const PERCENTILES = {median: 50, p75: 75, p95: 95, p99: 99}

const COMPARISONS = {'=': '=', '!=': '!=', '<': '<', '<=': '<=', '>': '>', '>=': '>='}

function isColumn(field: string): field is keyof typeof COLUMNS {
  return Object.hasOwn(COLUMNS, field)
}

export function columnSql(column: string): SQL | undefined {
  return isColumn(column) ? sql`${COLUMNS[column]}` : undefined
}

function fieldSql(field: string): SQL {
  return columnSql(field) ?? sql`json_extract(${logEvents.data}, ${`$.${field}`})`
}

type Window = Pick<LogsQueryInput, 'since' | 'until' | 'text'>

export function escapeLike(text: string): string {
  return text.replaceAll(/[\\%_]/g, (match) => `\\${match}`)
}

export function likeSql(target: SQLWrapper, pattern: string): SQL {
  return sql`${target} like ${pattern} escape '\\'`
}

function whereSql(input: Window, where: SQL | undefined): SQL | undefined {
  const text = input.text === undefined ? undefined : `%${escapeLike(input.text)}%`
  return and(
    input.since === undefined ? undefined : gte(logEvents.timestamp, input.since),
    input.until === undefined ? undefined : lte(logEvents.timestamp, input.until),
    text === undefined ? undefined : or(likeSql(logEvents.message, text), likeSql(logEvents.data, text)),
    where,
  )
}

const CursorSchema = z.object({value: z.union([z.string(), z.number(), z.null()]), id: z.string()})

export type Cursor = z.infer<typeof CursorSchema>

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url')
}

export function decodeCursor(text: string): Cursor | undefined {
  try {
    return CursorSchema.safeParse(JSON.parse(Buffer.from(text, 'base64url').toString('utf8'))).data
  } catch {
    return undefined
  }
}

function afterCursor(expression: SQL, direction: SortDirection, cursor: Cursor): SQL | undefined {
  const {value, id} = cursor
  if (direction === 'desc' && value === null) return sql`(${expression} is null and ${logEvents.id} < ${id})`
  if (direction === 'desc')
    return sql`(${expression} < ${value} or (${expression} = ${value} and ${logEvents.id} < ${id}) or ${expression} is null)`
  if (value === null) return sql`((${expression} is null and ${logEvents.id} > ${id}) or ${expression} is not null)`
  return sql`(${expression} > ${value} or (${expression} = ${value} and ${logEvents.id} > ${id}))`
}

export type RawQuery = {where: SQL | undefined; sort: SQL; direction: SortDirection}

export function rawQuery(input: LogsQueryInput, where: SQL | undefined, cursor: Cursor | undefined): RawQuery {
  const by = input.order?.by ?? 'timestamp'
  const sort = fieldSql(by.startsWith('measure:') ? 'timestamp' : by)
  const direction = input.order?.dir ?? 'desc'
  const after = cursor === undefined ? undefined : afterCursor(sort, direction, cursor)
  return {where: and(whereSql(input, where), after), sort, direction}
}

export function orderSql(query: RawQuery): SQL[] {
  const order = query.direction === 'desc' ? desc : asc
  return [order(query.sort), order(logEvents.id)]
}

export function isGrouped(input: LogsQueryInput): boolean {
  return (input.measures?.length ?? 0) > 0
}

function name(prefix: string, index: number): SQL {
  return sql.raw(`${prefix}${index}`)
}

function bucketSql(size: number): SQL {
  return sql`strftime('%Y-%m-%dT%H:%M:%fZ', (cast(unixepoch(${logEvents.timestamp}, 'subsec') * 1000 as integer) / ${sql.raw(String(size))} * ${sql.raw(String(size))}) / 1000.0, 'unixepoch')`
}

function percentile(measure: Measure): number | undefined {
  if (measure.fn === 'median' || measure.fn === 'p75' || measure.fn === 'p95' || measure.fn === 'p99')
    return PERCENTILES[measure.fn]
  return undefined
}

function aggregateSql(measure: Measure, index: number): SQL {
  const value = name('v', index)
  const rank = percentile(measure)
  if (rank !== undefined)
    return sql`max(case when ${name('r', index)} = (${name('n', index)} * ${sql.raw(String(rank))} + 99) / 100 then ${value} end)`
  if (measure.fn === 'count') return measure.field === undefined ? sql`count(*)` : sql`count(${value})`
  if (measure.fn === 'count_unique') return sql`count(distinct ${value})`
  return sql`${sql.raw(measure.fn)}(${value})`
}

function partitionSql(partition: readonly SQL[], extra: SQL | undefined): SQL {
  const parts = extra === undefined ? [...partition] : [...partition, extra]
  return parts.length === 0 ? sql`` : sql`partition by ${sql.join(parts, sql`, `)}`
}

function windowsSql(measures: readonly Measure[], partition: readonly SQL[]): SQL[] {
  return measures.flatMap((measure, index) => {
    if (percentile(measure) === undefined) return []
    const value = name('v', index)
    return [
      sql`case when ${value} is null then null else row_number() over (${partitionSql(partition, sql`${value} is null`)} order by ${value}) end as ${name('r', index)}`,
      sql`count(${value}) over (${partitionSql(partition, undefined)}) as ${name('n', index)}`,
    ]
  })
}

function havingSql(input: LogsQueryInput, measures: readonly Measure[]): SQL {
  const having = (input.having ?? []).flatMap((condition) => {
    const measure = measures[condition.measure]
    if (measure === undefined) return []
    return [sql`${aggregateSql(measure, condition.measure)} ${sql.raw(COMPARISONS[condition.op])} ${condition.value}`]
  })
  return having.length === 0 ? sql`` : sql`having ${sql.join(having, sql` and `)}`
}

function aggregatedSql(source: SQL, partition: readonly SQL[], measures: readonly Measure[], having: SQL): SQL {
  const windows = windowsSql(measures, partition)
  const ranked = windows.length === 0 ? source : sql`(select *, ${sql.join(windows, sql`, `)} from ${source})`
  const columns = [
    ...partition,
    ...measures.map((measure, index) => sql`${aggregateSql(measure, index)} as ${name('m', index)}`),
  ]
  const grouping = partition.length === 0 ? sql`` : sql`group by ${sql.join([...partition], sql`, `)}`
  return sql`select ${sql.join(columns, sql`, `)} from ${ranked} ${grouping} ${having}`
}

function isSpanPath(key: LogGroupKey): key is {path: 'span'} {
  return typeof key !== 'string'
}

function groupKeySql(key: LogGroupKey): SQL {
  return isSpanPath(key) ? sql`span_tree.path` : fieldSql(key)
}

const SPAN_DEPTH = 64

function spanTreeSql(condition: SQL | undefined): SQL[] {
  const traces = sql`select ${logEvents.traceId} from ${logEvents} where ${and(sql`${logEvents.kind} = 'span'`, condition) ?? sql`1`}`
  const rows = sql`select ${logEvents.id} as id, ${logEvents.traceId} as trace, json_extract(${logEvents.data}, '$.spanId') as span, json_extract(${logEvents.data}, '$.parentSpanId') as parent, json_extract(${logEvents.data}, '$.name') as name from ${logEvents} where ${logEvents.kind} = 'span' and ${logEvents.traceId} in (${traces})`
  const roots = sql`select id, trace, span, json_array(name) as path from span_rows as child where child.parent is null or not exists (select 1 from span_rows as above where above.trace = child.trace and above.span = child.parent)`
  const children = sql`select child.id, child.trace, child.span, json_insert(span_tree.path, '$[#]', child.name) from span_rows as child join span_tree on child.trace = span_tree.trace and child.parent = span_tree.span where json_array_length(span_tree.path) < ${sql.raw(String(SPAN_DEPTH))}`
  return [sql`span_rows as (${rows})`, sql`span_tree(id, trace, span, path) as (${roots} union all ${children})`]
}

function baseSql(input: LogsQueryInput, where: SQL | undefined, measures: readonly Measure[]): SQL {
  const groups = input.groupBy ?? []
  const columns = [
    ...groups.map((key, index) => sql`${groupKeySql(key)} as ${name('g', index)}`),
    sql`${input.bucket === undefined ? sql`null` : bucketSql(BUCKET_MS[input.bucket])} as b`,
    ...measures.map(
      (measure, index) => sql`${measure.field === undefined ? sql`1` : fieldSql(measure.field)} as ${name('v', index)}`,
    ),
  ]
  const source = groups.some(isSpanPath)
    ? sql`${logEvents} join span_tree on span_tree.id = ${logEvents.id}`
    : sql`${logEvents}`
  const condition = whereSql(input, where)
  return sql`select ${sql.join(columns, sql`, `)} from ${source} ${condition === undefined ? sql`` : sql`where ${condition}`}`
}

function foldedSql(groupKeys: readonly SQL[], measures: readonly Measure[]): SQL {
  const matches = sql.join(
    groupKeys.map((key) => sql`top.${key} is base.${key}`),
    sql` and `,
  )
  const kept = sql`exists (select 1 from top where ${matches})`
  const columns = [
    ...groupKeys.map((key) => sql`case when ${kept} then base.${key} end as ${key}`),
    sql`base.b as b`,
    sql`case when ${kept} then 0 else 1 end as other`,
    ...measures.map((_, index) => sql`base.${name('v', index)} as ${name('v', index)}`),
  ]
  return sql`(select ${sql.join(columns, sql`, `)} from base)`
}

function groupOrderSql(input: LogsQueryInput): SQL {
  const order = input.order
  if (order === undefined) return sql`order by b asc, m0 desc`
  const direction = sql.raw(order.dir)
  if (order.by.startsWith('measure:'))
    return sql`order by ${name('m', Number(order.by.slice('measure:'.length)))} ${direction}`
  const groupIndex = (input.groupBy ?? []).indexOf(order.by)
  return sql`order by ${groupIndex >= 0 ? name('g', groupIndex) : sql`b`} ${direction}`
}

function withSql(input: LogsQueryInput, where: SQL | undefined, tables: readonly SQL[]): SQL {
  const spans = (input.groupBy ?? []).some(isSpanPath)
  const all = spans ? [...spanTreeSql(whereSql(input, where)), ...tables] : tables
  return sql`with ${spans ? sql`recursive ` : sql``}${sql.join([...all], sql`, `)}`
}

export function groupedSql(input: LogsQueryInput, where: SQL | undefined): SQL {
  const groups = input.groupBy ?? []
  const measures = input.measures ?? []
  const groupKeys = groups.map((_, index) => name('g', index))
  const base = sql`base as (${baseSql(input, where, measures)})`
  const order = groupOrderSql(input)
  const having = havingSql(input, measures)
  if (input.topN === undefined || groupKeys.length === 0) {
    const grouped = aggregatedSql(sql`base`, [...groupKeys, sql`b`], measures, having)
    return sql`${withSql(input, where, [base])} select * from (${grouped}) ${order}`
  }
  const firstMeasure = measures.slice(0, 1)
  const ranking = aggregatedSql(sql`base`, groupKeys, firstMeasure, sql``)
  const top = sql`top as (select ${sql.join(groupKeys, sql`, `)} from (${ranking}) order by m0 desc limit ${input.topN})`
  const grouped = aggregatedSql(foldedSql(groupKeys, measures), [...groupKeys, sql`b`, sql`other`], measures, having)
  return sql`${withSql(input, where, [base, top])} select * from (${grouped}) ${order}`
}

const GroupRowSchema = z.record(z.string(), z.unknown())

const KeySchema = z.union([z.string(), z.number(), z.null()]).catch(null)

const ValueSchema = z.number().nullable().catch(null)

const SpanNamesSchema = z.array(z.string())

function readSpanPath(value: unknown): string[] | null {
  if (typeof value !== 'string') return null
  try {
    return SpanNamesSchema.safeParse(JSON.parse(value)).data ?? null
  } catch {
    return null
  }
}

function spanPathColumn(input: LogsQueryInput): string | undefined {
  const index = (input.groupBy ?? []).findIndex(isSpanPath)
  return index < 0 ? undefined : `g${index}`
}

export function readGroup(row: unknown, input: LogsQueryInput): LogGroup {
  const fields = GroupRowSchema.parse(row)
  const groups = input.groupBy ?? []
  const other = fields['other'] === 1
  const keys = Object.fromEntries(
    groups.flatMap((key, index) =>
      isSpanPath(key) ? [] : [[key, other ? null : KeySchema.parse(fields[`g${index}`])]],
    ),
  )
  const pathColumn = spanPathColumn(input)
  return {
    keys,
    bucket: z.string().nullable().catch(null).parse(fields['b']),
    path: pathColumn === undefined || other ? null : readSpanPath(fields[pathColumn]),
    values: (input.measures ?? []).map((_, index) => ValueSchema.parse(fields[`m${index}`])),
    other,
  }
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

function attributesWhereSql(input: LogsAttributesInput, where: SQL | undefined, extra: SQL): SQL {
  return and(whereSql(input, where), extra) ?? extra
}

export function attributeKeysSql(input: LogsAttributesInput, where: SQL | undefined): SQL {
  const columns = sql.join(
    ATTRIBUTE_COLUMNS.map((column) => sql`${column}, ${COLUMNS[column]}`),
    sql`, `,
  )
  const fields = sql`json_patch(json_object(${columns}), coalesce(${logEvents.data}, '{}'))`
  return sql`select attribute.key as "key", count(*) as "count" from ${logEvents}, json_each(${fields}) as attribute where ${attributesWhereSql(input, where, sql`attribute.type != 'null'`)} group by "key" order by "count" desc, "key" asc limit ${input.limit}`
}

export function attributeValuesSql(input: LogsAttributesInput, where: SQL | undefined, key: string): SQL {
  const value = fieldSql(key)
  return sql`select ${value} as "value", count(*) as "count" from ${logEvents} where ${attributesWhereSql(input, where, sql`${value} is not null`)} group by "value" order by "count" desc, "value" asc limit ${input.limit}`
}

const AttributeKeySchema = z.object({key: z.string(), count: z.number()})

const AttributeValueSchema = z.object({
  value: z.union([z.string(), z.number(), z.boolean(), z.null()]).catch(null),
  count: z.number(),
})

export function readAttributeKeys(rows: readonly unknown[]): LogsAttributesOutput['keys'] {
  return rows.map((row) => AttributeKeySchema.parse(row))
}

export function readAttributeValues(rows: readonly unknown[]): LogsAttributesOutput['values'] {
  return rows.map((row) => AttributeValueSchema.parse(row))
}
