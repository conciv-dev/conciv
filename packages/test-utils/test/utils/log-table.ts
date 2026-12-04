import type {EngineClient} from '@conciv/client'
import type {LogEvent, LogsAttributesInput, LogsQueryInput} from '@conciv/protocol'

type Level = 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal'

type Seed = readonly [Level, string, string, Record<string, unknown>]

const seeds: readonly Seed[] = [
  [
    'info',
    '2026-12-02T10:00:00.000Z',
    'shop',
    {
      message: 'Event alpha',
      status: 200,
      durationMs: 10,
      method: 'GET',
      path: '/a',
      requestId: 'r1',
      kind: 'request',
      http: {method: 'GET'},
      ok: true,
      tag: 'a%b',
    },
  ],
  [
    'warn',
    '2026-12-02T10:00:30.000Z',
    'shop',
    {
      message: 'event ALPHA',
      status: 404,
      durationMs: 12.5,
      kind: 'timing',
      'http.method': 'PUT',
      ok: false,
      tag: 'a_b',
    },
  ],
  [
    'error',
    '2026-12-02T10:01:00.000Z',
    'Shop',
    {message: 'école', status: 500, sessionId: 's1', ok: null, tag: 'axb', neg: -5},
  ],
  [
    'fatal',
    '2026-12-02T10:01:00.001Z',
    'shop',
    {message: 'ÉCOLE', status: 503, path: '/checkout', ok: 'true', code: 404},
  ],
  [
    'info',
    '2026-12-02T10:04:59.999Z',
    'cart',
    {message: '100% done', status: 0, durationMs: 0, kind: 'request', list: [1, 2, 3]},
  ],
  ['debug', '2026-12-02T10:05:00.000Z', 'cart', {message: '100 done', status: -1, durationMs: 1000, neg: -0.5}],
  ['trace', '2026-12-02T10:59:59.999Z', 'shop', {message: 'snake_case', sessionId: 's2', tag: 'a\\b'}],
  ['info', '2026-12-02T11:00:00.000Z', 'shop', {message: 'snakeXcase', error: 'plain string error'}],
  ['error', '2026-12-02T12:00:00.000Z', 'cart', {error: {code: 'E1'}, status: '404'}],
  ['warn', '2026-12-03T00:00:00.000Z', 'shop', {message: 'quote "q"', durationMs: '12ms', method: 7}],
  ['info', '2026-12-03T09:59:59.999Z', 'shop', {message: 'back\\slash', kind: 'timing', http: {method: 'POST'}}],
  ['error', '2026-12-03T10:00:00.000Z', 'cart', {message: 'emoji 😀', status: 404}],
  ['fatal', '2026-12-03T11:00:00.000Z', 'shop', {message: 'fullwidth Ａ', status: 500, sessionId: 's1'}],
  [
    'info',
    '2026-12-03T11:00:00.000Z',
    'shop',
    {message: 'ß straße', timestamp: '1999-01-01T00:00:00.000Z', level: 'fatal', service: 'spoof', environment: 'prod'},
  ],
  ['info', '2026-12-03T12:00:00+02:00', 'cart', {message: 'offset time'}],
  ['info', '2026-12-03T13:00:00.000Z', 'shop', {message: 'Zebra', status: 200, durationMs: 12.5, kind: 'request'}],
  ['info', '2026-12-02T10:00:00.000Z', 'shop', {message: 'apple', status: 200}],
  ['warn', '2026-12-02T10:00:00.000Z', 'cart', {message: 'tie', status: 200, durationMs: 10}],
  ['info', '1969-12-31T23:59:59.999Z', 'cart', {message: 'before 1970'}],
]

const wheres = [
  'true',
  'level == "error"',
  'level in ["error", "fatal"]',
  'service == "shop"',
  'source == "client"',
  'sessionId == "s1"',
  'status == 404',
  'status == "404"',
  'status == 404.0',
  '!(status == 404)',
  '!(status < 1)',
  '!(status in [404, "GET"])',
  '!status.contains("e")',
  'status >= 500',
  'status >= "500"',
  'durationMs > 10',
  'durationMs == 12.5',
  'message.contains("alpha")',
  'message.startsWith("100%")',
  'message.matches("^[Ee]vent")',
  'message == "école"',
  'has(data.kind)',
  '!has(data.kind)',
  'data.kind == "request"',
  'data.http.method == "GET"',
  'data["http.method"] == "PUT"',
  'data.?http.?method.orValue("") == "POST"',
  'data.ok == true',
  'data.ok',
  'data.neg < 0',
  'data.code == 404',
  'data.status == "404"',
  'data.list.exists(x, x == 2)',
  'size(data) > 3',
  'level == "info" || status >= 500',
  'level == "info" && data.kind == "request"',
  'error == "plain string error"',
  'has(data.error)',
  'method == "GET" && path == "/a"',
  'requestId == "r1"',
  'timestamp >= "2026-12-03"',
  'level == "info" && service == "shop" && status == 200',
  'statsu == 1',
  'has(status)',
  '1 + 1',
]

const ORDERS = ['timestamp', 'level', 'service', 'status', 'durationMs', 'path', 'message'] as const

export const queries: readonly LogsQueryInput[] = [
  ...wheres.map((where) => ({where, limit: 2000})),
  ...['e', 'E', 'É', 'é', 'alpha', 'request', 'get', '%', '_', 'a%b', 'kind', '\\', '"q"'].map((text) => ({
    text,
    limit: 2000,
  })),
  ...[
    {since: '2026-12-02T10:01:00Z'},
    {since: '2026-12-02T12:01:00+02:00'},
    {until: '2026-12-02T12:01:00+02:00'},
    {since: '2026-12-02T10:00:00.000Z', until: '2026-12-02T10:05:00.000Z'},
    {since: 'garbage'},
  ].map((window) => ({...window, limit: 2000})),
  ...ORDERS.flatMap((by) =>
    (['asc', 'desc'] as const).flatMap((dir): LogsQueryInput[] => [
      {order: {by, dir}, limit: 2000},
      {where: 'level != "trace" || false', order: {by, dir}, limit: 2000},
    ]),
  ),
  ...[
    ['level'],
    ['service'],
    ['status'],
    ['data.kind'],
    ['data.ok'],
    ['data.http.method'],
    ['level', 'data.kind'],
    ['sessionId'],
    ['plugin'],
  ].flatMap((groupBy): LogsQueryInput[] => [
    {groupBy, limit: 2000},
    {groupBy, limit: 2},
    {groupBy, where: 'true || false', limit: 2},
    {groupBy, order: {by: 'count', dir: 'asc'}, limit: 2000},
    {groupBy, order: {by: groupBy[0] ?? 'count', dir: 'desc'}, limit: 2000},
  ]),
  ...(['1m', '5m', '1h', '1d'] as const).flatMap((bucket): LogsQueryInput[] => [
    {bucket, limit: 2000},
    {bucket, groupBy: ['level'], where: 'status >= 0', limit: 3},
    {bucket, order: {by: 'bucket', dir: 'desc'}, limit: 2000},
  ]),
]

export const attributes: readonly LogsAttributesInput[] = [
  {limit: 50},
  {limit: 3},
  {where: 'level == "error" || false', limit: 50},
  ...[
    'level',
    'service',
    'status',
    'durationMs',
    'message',
    'data.kind',
    'data.ok',
    'data.tag',
    'data.http',
    'data.http.method',
    'plugin',
    'data',
  ].flatMap((key) => [
    {key, limit: 50},
    {key, limit: 2},
    {key, where: 'has(data.kind) || false', limit: 50},
  ]),
]

function readFailure(error: unknown): unknown {
  return typeof error === 'object' && error !== null && 'code' in error && 'message' in error
    ? {code: error.code, message: error.message}
    : {thrown: String(error)}
}

function comparable(answer: unknown): unknown {
  return JSON.parse(
    JSON.stringify(answer, (key, value: unknown) => {
      if (key === 'id' || key === 'createdAt') return undefined
      if (key === 'next') return value === null ? null : 'more'
      return value
    }),
  )
}

async function settle(call: () => Promise<unknown>): Promise<unknown> {
  return call().then(comparable, readFailure)
}

function sorted(rows: readonly LogEvent[], by: string): unknown {
  return {
    order: rows.map((row) => Object.entries(row).find(([key]) => key === by)?.[1] ?? null),
    rows: comparable(
      rows.toSorted((left, right) => JSON.stringify(left.data).localeCompare(JSON.stringify(right.data))),
    ),
  }
}

async function readRows(rpc: EngineClient, input: LogsQueryInput): Promise<unknown> {
  const {events, ...rest} = await rpc.logs.query(input)
  return {...rest, events: sorted(events, input.order?.by ?? 'timestamp')}
}

async function readPages(rpc: EngineClient, input: LogsQueryInput, cursor?: string): Promise<LogEvent[]> {
  const page = await rpc.logs.query({...input, cursor})
  return page.next === null ? page.events : [...page.events, ...(await readPages(rpc, input, page.next))]
}

export async function answers(rpc: EngineClient) {
  await rpc.logs.setLevel({level: 'off', scope: 'engine'})
  await rpc.logs.setLevel({level: 'trace', scope: 'widget'})
  await rpc.logs.write({
    events: seeds.map(([level, timestamp, service, fields], index) => ({
      level,
      timestamp,
      service,
      fields: {n: index, ...fields},
    })),
  })
  const rows = await Promise.all(queries.map((input) => settle(() => readRows(rpc, input))))
  const pages = await Promise.all(
    ORDERS.map((by) =>
      settle(async () =>
        sorted(await readPages(rpc, {where: 'level != "fatal" || false', order: {by, dir: 'asc'}, limit: 4}), by),
      ),
    ),
  )
  const keys = await Promise.all(attributes.map((input) => settle(() => rpc.logs.attributes(input))))
  return {rows, pages, keys}
}
