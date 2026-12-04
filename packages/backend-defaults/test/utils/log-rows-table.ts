import {Effect, Option, Stream} from 'effect'
import {LogsAttributesInput, LogsQueryInput, ROW_ORDER, type ClientLogEvent} from '@conciv/protocol'
import {clientEventRow} from '@internal/logs-query/client-event'
import {sortValue, type GroupRequest} from '@internal/logs-query/rows'
import * as LogRows from '@internal/logs-query/log-rows'
import * as Logs from '@internal/logs-query/logs'

type Seed = readonly [ClientLogEvent['level'], string, string, Record<string, unknown>]

const seeds: readonly Seed[] = [
  ['info', '2026-12-02T10:00:00.000Z', 'shop', {message: 'Event alpha', status: 200, durationMs: 10, kind: 'request'}],
  ['warn', '2026-12-02T10:00:00.000Z', 'shop', {message: 'event ALPHA', status: 404, durationMs: 12.5, code: 404}],
  ['error', '2026-12-02T10:00:00.000Z', 'Shop', {message: 'école', status: 500, sessionId: 's1', code: '404'}],
  ['fatal', '2026-12-02T10:04:59.999Z', 'shop', {message: 'ÉCOLE', path: '/checkout', code: true, http: {m: 'GET'}}],
  ['info', '2026-12-02T10:05:00.000Z', 'cart', {message: '100% done', status: 0, durationMs: 0, tag: 'a%b'}],
  ['debug', '2026-12-02T10:59:59.999Z', 'cart', {message: 'snake_case', tag: 'a_b', ok: null}],
  ['trace', '2026-12-02T11:00:00.000Z', 'shop', {message: 'back\\slash', tag: 'a\\b', ok: false}],
  ['info', '2026-12-03T00:00:00.000Z', 'shop', {message: 'mark 😀', status: 404, kind: 'timing'}],
  ['info', '2026-12-03T00:00:00.000Z', 'shop', {message: 'mark Ａ', status: 200, ok: true, kind: 'request'}],
  ['error', '2026-12-03T10:00:00.000Z', 'cart', {error: 'plain', status: 503}],
  ['info', '1969-12-31T23:59:59.999Z', 'cart', {message: 'before 1970', kind: 'request'}],
  ['warn', '1969-12-31T23:00:00.000Z', 'cart', {}],
  ...[[1], [1], '[1]', '[1]', 'other', 'other', 'other'].map((value): Seed => [
    'info',
    '2026-12-04T00:00:00.000Z',
    'value',
    {value},
  ]),
  [
    'info',
    '2026-12-04T00:00:00.000Z',
    'value',
    {message: 'big', count: 9007199254740993n, ['k'.repeat(124)]: 1, constructor: 'reserved'},
  ],
]

const base = Date.parse('2027-01-01T00:00:00.000Z')

export const rows = seeds.map(([level, timestamp, service, fields], index) =>
  clientEventRow({level, timestamp, service, fields}, base + index * 1000, 'local'),
)

export const narrows: readonly LogRows.Narrow[] = [
  {pushed: []},
  ...['%', '_', '\\', 'a%b', 'a_b', 'E', 'e', 'é', 'É', 'alpha', 'ß', 'kind', 'request', '😀'].map((text) => ({
    text,
    pushed: [],
  })),
  {since: '2026-12-02T10:00:00.000Z', until: '2026-12-02T10:05:00.000Z', pushed: []},
  {until: '1970-01-01T00:00:00.000Z', pushed: []},
  {pushed: [{column: 'level', values: ['error', 'fatal']}]},
  {pushed: [{column: 'service', values: ['Shop']}]},
  {pushed: [{column: 'status', values: [404]}]},
  {
    pushed: [
      {column: 'source', values: ['client']},
      {column: 'sessionId', values: ['s1']},
    ],
  },
  {text: 'e', pushed: [{column: 'service', values: ['shop']}]},
]

const groups: readonly GroupRequest[] = [
  ...[
    ['id'],
    ['level'],
    ['service'],
    ['status'],
    ['data.kind'],
    ['data.code'],
    ['data.ok'],
    ['data.http'],
    ['data.value'],
    ['level', 'data.kind'],
  ].flatMap((groupBy): GroupRequest[] => [
    {groupBy, limit: 50},
    {groupBy, limit: 2},
    {groupBy, order: {by: 'count', dir: 'asc'}, limit: 50},
    {groupBy, order: {by: groupBy[0] ?? 'count', dir: 'desc'}, limit: 50},
  ]),
  ...(['1m', '5m', '1h', '1d'] as const).flatMap((bucket): GroupRequest[] => [
    {bucket, limit: 50},
    {bucket, groupBy: ['level'], order: {by: 'bucket', dir: 'desc'}, limit: 3},
  ]),
]

const valueKeys = [
  'id',
  'level',
  'service',
  'status',
  'durationMs',
  'message',
  'data.kind',
  'data.code',
  'data.ok',
  'data.http',
  'data.value',
]

function readAllPages(source: LogRows.Interface, narrow: LogRows.Narrow, order: LogRows.RowOrder) {
  const pages = Stream.paginate(undefined, (after: LogRows.Cursor | undefined) =>
    source.page(narrow, {order, after, size: 3}).pipe(
      Effect.map((found) => {
        const last = found.at(-1)
        const next =
          found.length < 3 || last === undefined
            ? Option.none()
            : Option.some({value: sortValue(last, order.by), id: last.id})
        return [found.map((row) => row.id), next] as const
      }),
    ),
  )
  return Stream.runCollect(pages)
}

function readAllScanned(source: LogRows.Interface, narrow: LogRows.Narrow) {
  const fields = new Set(['id', 'level', 'status', 'data'])
  const scanned = Stream.paginate('', (after: string) =>
    source.scan(narrow, {after, size: 5, fields}).pipe(
      Effect.map((found) => {
        const last = found.at(-1)
        return [
          found,
          found.length < 5 || last === undefined ? Option.none() : Option.some(String(last['id'])),
        ] as const
      }),
    ),
  )
  return Stream.runCollect(scanned)
}

export const answers = Effect.gen(function* () {
  const source = yield* LogRows.Service
  yield* source.insert(rows)
  const read = yield* Effect.forEach(narrows, (narrow) =>
    Effect.all({
      count: source.count(narrow),
      pages: Effect.forEach(
        ROW_ORDER.flatMap((by) => (['asc', 'desc'] as const).map((dir) => ({by, dir}))),
        (order) => readAllPages(source, narrow, order),
      ),
      scanned: readAllScanned(source, narrow),
      groups: Effect.forEach(groups, (request) => source.groupCounts(narrow, request)),
      keys: source
        .keyCounts(narrow)
        .pipe(
          Effect.map((counts) =>
            counts.toSorted((left, right) => String(left.value).localeCompare(String(right.value))),
          ),
        ),
      values: Effect.forEach(valueKeys, (key) =>
        Effect.all([source.valueCounts(narrow, key, 50), source.valueCounts(narrow, key, 2)]),
      ),
    }),
  )
  const topValue = [
    {key: 'data.value', limit: 1},
    {key: 'data.value', limit: 1, where: 'true'},
  ] as const
  const topGroup = [
    {groupBy: ['data.value'], limit: 1},
    {groupBy: ['data.value'], limit: 1, where: 'true'},
  ]
  const top = yield* Effect.all([
    Effect.forEach(topValue, (input) => Logs.attributes(LogsAttributesInput.parse(input))),
    Effect.forEach(topGroup, (input) => Logs.query(LogsQueryInput.parse(input))),
  ])
  const found = yield* source.find(rows[3]?.id ?? '')
  const missing = yield* source.find('no-such-row')
  const deleted = yield* source.deleteBefore(new Date(base + 5000).toISOString())
  const left = yield* source.count({pushed: []})
  return {read, top, found, missing, deleted, left}
})
