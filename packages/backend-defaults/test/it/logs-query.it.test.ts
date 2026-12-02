import {describe, expect} from 'vitest'
import {makeRpcClient} from '@conciv/client'
import {test} from '../utils/engine-test.js'

describe('reading the stored logs', () => {
  test('rows come newest first, a CEL where filters on columns and data paths in SQL with its values bound, its text methods and the text filter ignoring case and reading % and _ as text, an expression with no SQL form is refused at its position, page without overlap, refuse hostile field names before SQL, group with measures, buckets, having and top N in SQLite, and suggest the keys and top values to filter on', async ({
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

    const ours = `service == "${service}"`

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

    const all = await rpc.logs.query({where: ours, limit: 2000})
    expect(all.level).toBe('info')
    expect(all.groups).toEqual([])
    expect(all.next).toBeNull()
    expect(all.events).toHaveLength(12)
    expect(all.events.map((event) => [event.timestamp, event.message])).toEqual(
      events.map((_, index) => [stamp(index), `event ${index}`]).toReversed(),
    )

    const failing = await rpc.logs.query({where: `${ours} && status >= 500`})
    expect(failing.events.map((event) => event.status).toSorted()).toEqual([500, 503])
    const requests = await rpc.logs.query({where: `${ours} && kind == "request"`})
    expect(requests.events).toHaveLength(9)
    const tanstack = await rpc.logs.query({where: `${ours} && data.plugin in ["tanstack"]`})
    expect(tanstack.events).toHaveLength(8)
    const fineOnB = await rpc.logs.query({where: `${ours} && path.endsWith("b") && !(status == 404) && has(data.kind)`})
    expect(fineOnB.events.map((event) => event.durationMs).toSorted()).toEqual([100, 200, 300])
    const eitherSlow = await rpc.logs.query({where: `${ours} && (durationMs >= 400 || message.contains("EVENT 9"))`})
    expect(eitherSlow.events.map((event) => event.message).toSorted()).toEqual(['event 8', 'event 9'])
    expect((await rpc.logs.query({where: `${ours} && message.contains("event%9")`})).events).toEqual([])
    const textInAnyCase = await rpc.logs.query({where: ours, text: 'Event 1'})
    expect(textInAnyCase.events.map((event) => event.message).toSorted()).toEqual(['event 1', 'event 10', 'event 11'])
    expect((await rpc.logs.query({where: ours, text: 'event_1'})).events).toEqual([])
    for (const injection of [`${ours} && message == "x') or 1=1 --"`, `${ours} && data["a') or 1=1 --"] == 1`]) {
      expect((await rpc.logs.query({where: injection})).events).toEqual([])
    }
    const refused = `${ours} && message.matches("^event")`
    await expect(rpc.logs.query({where: refused})).rejects.toMatchObject({
      code: 'LOGS_WHERE',
      data: {position: refused.indexOf('message.'), end: refused.length, fix: 'use startsWith, endsWith or contains'},
    })
    await expect(rpc.logs.attributes({where: `${ours} && status >=`})).rejects.toMatchObject({
      code: 'LOGS_WHERE',
      data: {position: `${ours} && status >=`.length},
    })

    const first = await rpc.logs.query({where: ours, limit: 5})
    const second = await rpc.logs.query({where: ours, limit: 5, cursor: first.next ?? undefined})
    const third = await rpc.logs.query({where: ours, limit: 5, cursor: second.next ?? undefined})
    expect([first.events.length, second.events.length, third.events.length]).toEqual([5, 5, 2])
    expect(third.next).toBeNull()
    expect([...first.events, ...second.events, ...third.events].map((event) => event.id)).toEqual(
      all.events.map((event) => event.id),
    )
    await expect(rpc.logs.query({where: ours, limit: 2001})).rejects.toMatchObject({code: 'BAD_REQUEST'})
    for (const hostile of ["x') or 1=1 --", '__proto__.a', 'a..b', '$.a']) {
      await expect(rpc.logs.query({groupBy: [hostile], measures: [{fn: 'count'}]})).rejects.toMatchObject({
        code: 'BAD_REQUEST',
      })
      await expect(rpc.logs.attributes({key: hostile})).rejects.toMatchObject({code: 'BAD_REQUEST'})
    }

    const byPath = await rpc.logs.query({
      where: ours,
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
        {keys: {path: '/a'}, bucket: null, path: null, values: [5, 40, 50, 3], other: false},
        {keys: {path: '/b'}, bucket: null, path: null, values: [4, 300, 400, 1], other: false},
        {keys: {path: '/c'}, bucket: null, path: null, values: [3, 7, 7, 2], other: false},
      ],
    })

    const perMinute = await rpc.logs.query({where: ours, bucket: '1m', measures: [{fn: 'count'}]})
    expect(perMinute.groups).toEqual([
      {keys: {}, bucket: '2026-12-02T10:00:00.000Z', path: null, values: [6], other: false},
      {keys: {}, bucket: '2026-12-02T10:01:00.000Z', path: null, values: [6], other: false},
    ])

    const busy = await rpc.logs.query({
      where: ours,
      groupBy: ['path'],
      measures: [{fn: 'count'}],
      having: [{measure: 0, op: '>', value: 3}],
      order: {by: 'path', dir: 'asc'},
    })
    expect(busy.groups).toEqual([
      {keys: {path: '/a'}, bucket: null, path: null, values: [5], other: false},
      {keys: {path: '/b'}, bucket: null, path: null, values: [4], other: false},
    ])

    const topTwo = await rpc.logs.query({
      where: ours,
      groupBy: ['path'],
      bucket: '1m',
      measures: [{fn: 'count'}],
      topN: 2,
    })
    expect(topTwo.groups).toEqual(
      expect.arrayContaining([
        {keys: {path: '/a'}, bucket: '2026-12-02T10:00:00.000Z', path: null, values: [5], other: false},
        {keys: {path: '/b'}, bucket: '2026-12-02T10:00:00.000Z', path: null, values: [1], other: false},
        {keys: {path: '/b'}, bucket: '2026-12-02T10:01:00.000Z', path: null, values: [3], other: false},
        {keys: {path: null}, bucket: '2026-12-02T10:01:00.000Z', path: null, values: [3], other: true},
      ]),
    )
    expect(topTwo.groups).toHaveLength(4)

    const keys = await rpc.logs.attributes({where: ours, limit: 50})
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
      where: `${ours} && kind == "timing"`,
      limit: 50,
    })
    expect(timingKeys.keys).toEqual(expect.arrayContaining([{key: 'plugin', count: 3}]))
    expect(timingKeys.keys.map((entry) => entry.key)).not.toContain('status')

    const plugins = await rpc.logs.attributes({where: ours, key: 'plugin'})
    expect(plugins).toEqual({
      keys: [],
      values: [
        {value: 'tanstack', count: 8},
        {value: 'page', count: 4},
      ],
    })
    const failingStatus = await rpc.logs.attributes({
      where: `${ours} && status >= 500`,
      key: 'status',
    })
    expect(failingStatus.values).toEqual([
      {value: 500, count: 1},
      {value: 503, count: 1},
    ])
  })
})
