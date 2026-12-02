import {describe, expect} from 'vitest'
import {makeRpcClient} from '@conciv/client'
import {test} from '../utils/engine-test.js'

describe('reading the stored logs', () => {
  test('rows come newest first, filter on columns and data paths, page without overlap, refuse hostile field names before SQL, group with measures, buckets, having and top N in SQLite, and suggest the keys and top values to filter on', async ({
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

    const stamp = (index: number) => `2026-12-02T10:0${index < 6 ? 0 : 1}:${10 + index}.000Z`

    const engine = await createEngine({logLevel: 'info'})
    const rpc = makeRpcClient(engine.address.apiBase, {token: engine.address.token})
    await rpc.logs.write({
      events: events.map((fields, index) => ({
        level: 'info' as const,
        timestamp: stamp(index),
        service,
        fields: {message: `event ${index}`, ...fields},
      })),
    })

    const all = await rpc.logs.query({filters: [ours], limit: 2000})
    expect(all.level).toBe('info')
    expect(all.groups).toEqual([])
    expect(all.next).toBeNull()
    expect(all.events).toHaveLength(12)
    expect(all.events.map((event) => [event.timestamp, event.message])).toEqual(
      events.map((_, index) => [stamp(index), `event ${index}`]).toReversed(),
    )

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
      await expect(rpc.logs.attributes({key: hostile})).rejects.toMatchObject({code: 'BAD_REQUEST'})
    }

    const byPath = await rpc.logs.query({
      filters: [ours],
      groupBy: ['path'],
      measures: [
        {fn: 'count'},
        {fn: 'p75', field: 'durationMs'},
        {fn: 'p95', field: 'durationMs'},
        {fn: 'count_unique', field: 'sessionId'},
      ],
      order: {by: 'path', dir: 'asc'},
    })
    expect(byPath).toEqual({
      level: 'info',
      events: [],
      next: null,
      groups: [
        {keys: {path: '/a'}, bucket: null, values: [5, 40, 50, 3], other: false},
        {keys: {path: '/b'}, bucket: null, values: [4, 300, 400, 1], other: false},
        {keys: {path: '/c'}, bucket: null, values: [3, 7, 7, 2], other: false},
      ],
    })

    const perMinute = await rpc.logs.query({filters: [ours], bucket: '1m', measures: [{fn: 'count'}]})
    expect(perMinute.groups).toEqual([
      {keys: {}, bucket: '2026-12-02T10:00:00.000Z', values: [6], other: false},
      {keys: {}, bucket: '2026-12-02T10:01:00.000Z', values: [6], other: false},
    ])

    const busy = await rpc.logs.query({
      filters: [ours],
      groupBy: ['path'],
      measures: [{fn: 'count'}],
      having: [{measure: 0, op: '>', value: 3}],
      order: {by: 'path', dir: 'asc'},
    })
    expect(busy.groups).toEqual([
      {keys: {path: '/a'}, bucket: null, values: [5], other: false},
      {keys: {path: '/b'}, bucket: null, values: [4], other: false},
    ])

    const topTwo = await rpc.logs.query({
      filters: [ours],
      groupBy: ['path'],
      bucket: '1m',
      measures: [{fn: 'count'}],
      topN: 2,
    })
    expect(topTwo.groups).toEqual(
      expect.arrayContaining([
        {keys: {path: '/a'}, bucket: '2026-12-02T10:00:00.000Z', values: [5], other: false},
        {keys: {path: '/b'}, bucket: '2026-12-02T10:00:00.000Z', values: [1], other: false},
        {keys: {path: '/b'}, bucket: '2026-12-02T10:01:00.000Z', values: [3], other: false},
        {keys: {path: null}, bucket: '2026-12-02T10:01:00.000Z', values: [3], other: true},
      ]),
    )
    expect(topTwo.groups).toHaveLength(4)

    const keys = await rpc.logs.attributes({filters: [ours], limit: 50})
    expect(keys.values).toEqual([])
    expect(keys.keys).toEqual(
      expect.arrayContaining([
        {key: 'plugin', count: 12},
        {key: 'kind', count: 12},
        {key: 'path', count: 12},
        {key: 'status', count: 9},
      ]),
    )
    const timingKeys = await rpc.logs.attributes({
      filters: [ours, {field: 'kind', op: '=', value: 'timing'}],
      limit: 50,
    })
    expect(timingKeys.keys).toEqual(expect.arrayContaining([{key: 'plugin', count: 3}]))
    expect(timingKeys.keys.map((entry) => entry.key)).not.toContain('status')

    const plugins = await rpc.logs.attributes({filters: [ours], key: 'plugin'})
    expect(plugins).toEqual({
      keys: [],
      values: [
        {value: 'tanstack', count: 8},
        {value: 'page', count: 4},
      ],
    })
    const failingStatus = await rpc.logs.attributes({
      filters: [ours, {field: 'status', op: '>=', value: 500}],
      key: 'status',
    })
    expect(failingStatus.values).toEqual([
      {value: 500, count: 1},
      {value: 503, count: 1},
    ])
  })
})
