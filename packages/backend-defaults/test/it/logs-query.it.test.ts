import {describe, expect} from 'vitest'
import {countBy} from 'es-toolkit'
import {makeRpcClient} from '@conciv/client'
import {test} from '../utils/engine-test.js'

describe('reading the stored logs', () => {
  test('rows come newest first, filter on columns and data paths, page without overlap, refuse hostile field names before SQL, and group with measures, buckets, having and top N in SQLite', async ({
    createEngine,
  }) => {
    const service = 'logs-query-journey'

    const events = [
      {path: '/a', durationMs: 10, sessionId: 's1', status: 200, kind: 'request', plugin: 'tanstack'},
      {path: '/a', durationMs: 20, sessionId: 's1', status: 200, kind: 'request', plugin: 'tanstack'},
      {path: '/a', durationMs: 30, sessionId: 's2', status: 500, kind: 'request', plugin: 'tanstack'},
      {path: '/a', durationMs: 40, sessionId: 's2', status: 503, kind: 'request', plugin: 'tanstack'},
      {path: '/a', durationMs: 50, sessionId: 's3', status: 200, kind: 'request', plugin: 'tanstack'},
      {path: '/b', durationMs: 100, sessionId: 's1', status: 200, kind: 'request', plugin: 'page'},
      {path: '/b', durationMs: 200, sessionId: 's1', status: 200, kind: 'request', plugin: 'page'},
      {path: '/b', durationMs: 300, sessionId: 's1', status: 200, kind: 'request', plugin: 'page'},
      {path: '/b', durationMs: 400, sessionId: 's1', status: 404, kind: 'request', plugin: 'page'},
      {path: '/c', durationMs: 5, sessionId: 's4', kind: 'timing', plugin: 'tanstack'},
      {path: '/c', durationMs: 6, sessionId: 's5', kind: 'timing', plugin: 'tanstack'},
      {path: '/c', durationMs: 7, sessionId: 's4', kind: 'timing', plugin: 'tanstack'},
    ]

    const ours = {field: 'service', op: '=', value: service} as const

    const minute = (timestamp: string): string => `${timestamp.slice(0, 16)}:00.000Z`

    const engine = await createEngine({logLevel: 'info'})
    const rpc = makeRpcClient(engine.address.apiBase, {token: engine.address.token})
    await rpc.logs.write({
      events: events.map((fields, index) => ({
        level: 'info' as const,
        timestamp: new Date().toISOString(),
        service,
        fields: {message: `event ${index}`, ...fields},
      })),
    })

    const all = await rpc.logs.query({filters: [ours], limit: 2000})
    expect(all.level).toBe('info')
    expect(all.groups).toEqual([])
    expect(all.next).toBeNull()
    expect(all.events).toHaveLength(12)
    const timestamps = all.events.map((event) => event.timestamp)
    expect(timestamps).toEqual(timestamps.toSorted().toReversed())

    const failing = await rpc.logs.query({filters: [ours, {field: 'status', op: '>=', value: 500}]})
    expect(failing.events.map((event) => event.status).toSorted()).toEqual([500, 503])
    const requests = await rpc.logs.query({filters: [ours, {field: 'kind', op: '=', value: 'request'}]})
    expect(requests.events).toHaveLength(9)
    const tanstack = await rpc.logs.query({filters: [ours, {field: 'plugin', op: 'in', value: ['tanstack']}]})
    expect(tanstack.events).toHaveLength(8)

    const first = await rpc.logs.query({filters: [ours], limit: 5})
    const second = await rpc.logs.query({filters: [ours], limit: 5, cursor: first.next ?? undefined})
    const third = await rpc.logs.query({filters: [ours], limit: 5, cursor: second.next ?? undefined})
    expect([first.events.length, second.events.length, third.events.length]).toEqual([5, 5, 2])
    expect(third.next).toBeNull()
    expect([...first.events, ...second.events, ...third.events].map((event) => event.id)).toEqual(
      all.events.map((event) => event.id),
    )
    await expect(rpc.logs.query({filters: [ours], limit: 2001})).rejects.toMatchObject({code: 'BAD_REQUEST'})
    for (const hostile of ["x') or 1=1 --", '__proto__.a', 'a..b', '$.a']) {
      await expect(rpc.logs.query({filters: [{field: hostile, op: '=', value: 'x'}]})).rejects.toMatchObject({
        code: 'BAD_REQUEST',
      })
      await expect(rpc.logs.query({groupBy: [hostile], measures: [{fn: 'count'}]})).rejects.toMatchObject({
        code: 'BAD_REQUEST',
      })
    }

    const byPath = await rpc.logs.query({
      filters: [ours],
      groupBy: ['path'],
      measures: [{fn: 'count'}, {fn: 'p95', field: 'durationMs'}, {fn: 'count_unique', field: 'sessionId'}],
      order: {by: 'path', dir: 'asc'},
    })
    expect(byPath).toEqual({
      level: 'info',
      events: [],
      next: null,
      groups: [
        {keys: {path: '/a'}, bucket: null, values: [5, 50, 3]},
        {keys: {path: '/b'}, bucket: null, values: [4, 400, 1]},
        {keys: {path: '/c'}, bucket: null, values: [3, 7, 2]},
      ],
    })

    const perMinute = await rpc.logs.query({filters: [ours], bucket: '1m', measures: [{fn: 'count'}]})
    expect(perMinute.groups).toEqual(
      Object.entries(countBy(timestamps, minute))
        .toSorted(([left], [right]) => left.localeCompare(right))
        .map(([bucket, count]) => ({keys: {}, bucket, values: [count]})),
    )

    const busy = await rpc.logs.query({
      filters: [ours],
      groupBy: ['path'],
      measures: [{fn: 'count'}],
      having: [{measure: 0, op: '>', value: 3}],
      order: {by: 'path', dir: 'asc'},
    })
    expect(busy.groups).toEqual([
      {keys: {path: '/a'}, bucket: null, values: [5]},
      {keys: {path: '/b'}, bucket: null, values: [4]},
    ])

    const topTwo = await rpc.logs.query({
      filters: [ours],
      groupBy: ['path'],
      bucket: '1m',
      measures: [{fn: 'count'}],
      topN: 2,
    })
    const series = (row: {path: string; timestamp: string}) =>
      `${minute(row.timestamp)} ${row.path === '/c' ? 'other' : row.path}`
    const expected = countBy(
      all.events.map((event) => ({path: event.path ?? '', timestamp: event.timestamp})),
      series,
    )
    expect(
      Object.fromEntries(
        topTwo.groups.map((group) => [
          `${group.bucket} ${group.keys['other'] === true ? 'other' : group.keys['path']}`,
          group.values[0],
        ]),
      ),
    ).toEqual(expected)
    expect(topTwo.groups.find((group) => group.keys['other'] === true)?.keys).toEqual({path: null, other: true})
  })
})
