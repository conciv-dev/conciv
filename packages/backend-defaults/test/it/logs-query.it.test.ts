import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {afterAll, describe, expect} from 'vitest'
import {makeRpcClient} from '@conciv/client'
import type {LogsQueryInput} from '@conciv/protocol'
import {concivStateDir} from '@conciv/types/state-types'
import {test} from '../utils/engine-test.js'
import {AVAILABLE, messages, ours, readPages, service, settled, stamp, written} from '../utils/logs-journey.js'
import {findSpan, spanUnder, startCollector} from '../utils/otlp-collector.js'

describe('reading the stored logs', () => {
  const collector = startCollector()
  afterAll(() => collector.close())

  test("a client event is stored with its own time, level and service and its typed fields in columns; a CEL where filters with CEL's meaning, pushed down to SQL or run on each row with the same answers; an unknown field is refused with the fields there are; since and until take an offset; text matches values, never JSON keys; groups count in SQL or in memory alike, leaving out a row that lacks a group key; every row pages once in every order; the keys and top values suggest filters; a plugin reads, tails and follows the level; a where SQL cannot narrow over too many rows is refused, for rows as for counts; and each read is a named span carrying its pushdown and scan counts", async ({
    createEngine,
  }) => {
    const engine = await createEngine(
      {logLevel: 'info', plugins: ['./test/fixtures/plugins/insights-reader']},
      {env: {OTEL_EXPORTER_OTLP_ENDPOINT: await collector.endpoint()}},
    )
    const rpc = makeRpcClient(engine.address.apiBase, {token: engine.address.token})
    const beforeWrite = new Date().toISOString()
    await rpc.logs.write({
      events: [
        ...written.map(({level, fields}, index) => ({level, timestamp: stamp(index), service, fields})),
        {level: 'info', timestamp: '2099-01-01T00:00:00.000Z', service, fields: {message: 'from the future'}},
      ],
    })
    const afterWrite = new Date().toISOString()

    const all = await rpc.logs.query({where: ours, limit: 2000})
    expect(all.level).toBe('info')
    expect(all.events.map((event) => event.message)).toEqual([
      'from the future',
      'string error',
      'object error',
      'spoofed',
      null,
      'no status',
      'checkout timed out',
      'checkout failed',
      'event ALPHA',
      'Event alpha',
    ])
    const [future, stringError, objectError, spoofed, numericStatus, , , , , alpha] = all.events
    expect(future?.timestamp).toSatisfy((time: string) => time >= beforeWrite && time <= afterWrite)
    expect(spoofed).toMatchObject({
      timestamp: stamp(6),
      level: 'info',
      service,
      environment: future?.environment,
      source: 'client',
      data: null,
    })
    expect(spoofed?.environment).not.toBe('prod')
    expect(numericStatus).toMatchObject({status: null, message: null, data: {status: '404'}})
    expect(objectError).toMatchObject({error: null, data: {error: {code: 'E1'}}})
    expect(stringError).toMatchObject({error: 'plain string error', sessionId: 's1', data: null})
    expect(alpha).toMatchObject({status: 200, durationMs: 10, data: {kind: 'request', http: {method: 'GET'}}})

    const values = `${service}-values`
    const tooLong = 'k'.repeat(124)
    await rpc.logs.write({
      events: [
        {
          level: 'info',
          timestamp: stamp(1),
          service: values,
          fields: {message: 'big', count: 9007199254740993n, [tooLong]: 1, constructor: 'reserved'},
        },
        {level: 'info', timestamp: stamp(0), service: values, fields: {message: 'plain'}},
      ],
    })
    expect(
      (await rpc.logs.query({where: `service == "${values}"`})).events.map((event) => [event.message, event.data]),
    ).toEqual([
      ['big', {count: '9007199254740993', [tooLong]: 1, constructor: 'reserved'}],
      ['plain', null],
    ])
    const valueKeys = await rpc.logs.attributes({where: `service == "${values}"`, limit: 50})
    expect(await rpc.logs.attributes({where: `service == "${values}" || false`, limit: 50})).toEqual(valueKeys)
    expect(valueKeys.keys.map(({key}) => key)).toEqual([
      'environment',
      'level',
      'message',
      'service',
      'source',
      'data.count',
    ])

    await Promise.all(
      [
        'level == "error"',
        'level in ["error", "fatal"]',
        'source == "client" && status == 404',
        'sessionId == "s1"',
        'level == "info" && service == "other"',
      ].map(async (where) => {
        const pushed = await rpc.logs.query({where: `${ours} && ${where}`, limit: 2000})
        expect(await rpc.logs.query({where: `(${ours} && ${where}) || false`, limit: 2000})).toEqual(pushed)
      }),
    )
    expect(await messages(rpc, {where: `${ours} && level in ["error", "fatal"]`})).toEqual([
      'string error',
      'object error',
      'checkout timed out',
      'checkout failed',
    ])

    await Promise.all(
      (
        [
          ['!(status == 404)', ['checkout timed out', 'checkout failed', 'Event alpha']],
          ['status >= 500', ['checkout timed out', 'checkout failed']],
          ['status >= "500"', []],
          ['status == "404"', []],
          ['status == 404.0', ['event ALPHA']],
          ['data.?http.?method.orValue("") == "GET"', ['Event alpha']],
          ['has(data.status)', [null]],
          ['data.kind == "request"', ['no status', 'Event alpha']],
          ['!(data.kind == "request")', ['event ALPHA']],
          ['message.matches("^[Ee]vent")', ['event ALPHA', 'Event alpha']],
          ['message.contains("ALPHA")', ['event ALPHA']],
        ] as const
      ).map(async ([where, expected]) => expect(await messages(rpc, {where: `${ours} && ${where}`})).toEqual(expected)),
    )

    const textStatus = `${ours} && status >= "500"`
    const [wide] = (
      await rpc.logs.query({where: `data.rpc.method == "logs.query" && data.logs.where == '${textStatus}'`})
    ).events
    expect(wide?.data).toMatchObject({
      logs: {where: textStatus, limit: 200, complete: false, pushed: 'service', scanned: 10, matched: 0, skipped: 10},
    })

    const misspelt = `${ours} && statsu >= 500`
    await expect(rpc.logs.query({where: misspelt})).rejects.toMatchObject({
      code: 'LOGS_WHERE',
      message: 'Unknown field "statsu" in the logs where.',
      data: {position: misspelt.indexOf('statsu'), fix: AVAILABLE},
    })
    await expect(rpc.logs.query({where: `${ours} && has(status)`})).rejects.toMatchObject({code: 'LOGS_WHERE'})
    await expect(rpc.logs.query({where: `${ours} && size(level)`})).rejects.toMatchObject({code: 'LOGS_WHERE'})
    await expect(rpc.logs.attributes({where: `${ours} && status >=`})).rejects.toMatchObject({
      code: 'LOGS_WHERE',
      data: {position: `${ours} && status >=`.length},
    })
    await expect(rpc.logs.query({groupBy: ['plugin']})).rejects.toMatchObject({code: 'BAD_REQUEST'})
    await expect(rpc.logs.attributes({key: 'data'})).rejects.toMatchObject({code: 'BAD_REQUEST'})
    expect(await engine.rpc.call('insights-reader', 'errors', {where: misspelt})).toEqual({
      refused: 'Unknown field "statsu" in the logs where.',
    })

    expect(
      await messages(rpc, {where: ours, since: '2026-12-02T12:02:00+02:00', until: '2026-12-02T12:04:00+02:00'}),
    ).toEqual(['no status', 'checkout timed out', 'checkout failed'])
    await expect(rpc.logs.query({since: 'yesterday'})).rejects.toMatchObject({code: 'BAD_REQUEST'})

    expect(await messages(rpc, {where: ours, text: 'EVENT alpha'})).toEqual(['event ALPHA', 'Event alpha'])
    expect(await messages(rpc, {where: ours, text: 'request'})).toEqual(['no status', 'Event alpha'])
    expect(await messages(rpc, {where: ours, text: 'get'})).toEqual(['Event alpha'])
    await Promise.all(
      ['kind', '":"', 'http', '%', 'E_1'].map(async (text) =>
        expect(await messages(rpc, {where: ours, text})).toEqual([]),
      ),
    )

    const counted: LogsQueryInput = {where: ours, until: settled, groupBy: ['level', 'data.kind'], bucket: '1h'}
    const inSql = await rpc.logs.query(counted)
    expect(await rpc.logs.query({...counted, where: `(${ours}) || false`})).toEqual(inSql)
    const hour = '2026-12-02T10:00:00.000Z'
    expect(inSql.groups).toEqual([
      {keys: {level: 'info', 'data.kind': 'request'}, bucket: hour, count: 1},
      {keys: {level: 'info', 'data.kind': 'timing'}, bucket: hour, count: 1},
      {keys: {level: 'warn', 'data.kind': 'request'}, bucket: hour, count: 1},
    ])
    const byStatus: LogsQueryInput = {where: ours, until: settled, groupBy: ['status']}
    const statusGroups = await rpc.logs.query(byStatus)
    expect(await rpc.logs.query({...byStatus, where: `(${ours}) || false`})).toEqual(statusGroups)
    expect(statusGroups.groups.map((group) => group.keys['status'])).toEqual([200, 404, 500, 503])
    expect((await rpc.logs.query({...counted, limit: 2})).groups).toEqual(inSql.groups.slice(0, 2))
    const fewestFirst = await rpc.logs.query({...counted, groupBy: ['level'], order: {by: 'count', dir: 'asc'}})
    expect(fewestFirst.groups.map((group) => [group.keys['level'], group.count])).toEqual([
      ['fatal', 1],
      ['warn', 1],
      ['error', 3],
      ['info', 4],
    ])
    const clientRows = `${ours} && source == "client"`
    const scannedRows = `(${clientRows}) || false`
    const firstId: LogsQueryInput = {where: clientRows, until: settled, groupBy: ['id'], limit: 1}
    const oneGroup = await rpc.logs.query(firstId)
    expect(oneGroup.groups).toHaveLength(1)
    expect(await rpc.logs.query({...firstId, where: scannedRows})).toEqual(oneGroup)
    const topId = await rpc.logs.attributes({where: clientRows, until: settled, key: 'id', limit: 1})
    expect(topId.values).toHaveLength(1)
    expect(await rpc.logs.attributes({where: scannedRows, until: settled, key: 'id', limit: 1})).toEqual(topId)

    await Promise.all(
      (
        [
          undefined,
          {by: 'message', dir: 'asc'},
          {by: 'status', dir: 'desc'},
          {by: 'durationMs', dir: 'asc'},
          {by: 'level', dir: 'desc'},
        ] as const
      )
        .flatMap((order) => [ours, `(${ours}) || false`].map((where) => ({where, order})))
        .map(async ({where, order}) => {
          const paged = await readPages(rpc, {where, order, limit: 3})
          expect(paged).toEqual((await rpc.logs.query({where, order, limit: 2000})).events.map((event) => event.id))
          expect(new Set(paged).size).toBe(10)
        }),
    )

    const keys = await rpc.logs.attributes({where: ours, until: settled, limit: 50})
    expect(await rpc.logs.attributes({where: `(${ours}) || false`, until: settled, limit: 50})).toEqual(keys)
    expect(keys).toEqual({
      values: [],
      keys: [
        {key: 'environment', count: 9},
        {key: 'level', count: 9},
        {key: 'service', count: 9},
        {key: 'source', count: 9},
        {key: 'message', count: 8},
        {key: 'status', count: 4},
        {key: 'data.kind', count: 3},
        {key: 'durationMs', count: 2},
        {key: 'sessionId', count: 2},
        {key: 'data.error', count: 1},
        {key: 'data.http', count: 1},
        {key: 'data.status', count: 1},
        {key: 'error', count: 1},
        {key: 'path', count: 1},
      ],
    })
    await Promise.all(
      (
        [
          [
            ours,
            'data.kind',
            [
              {value: 'request', count: 2},
              {value: 'timing', count: 1},
            ],
          ],
          [
            `${ours} && status >= 400`,
            'status',
            [
              {value: 404, count: 1},
              {value: 500, count: 1},
              {value: 503, count: 1},
            ],
          ],
          [
            ours,
            'level',
            [
              {value: 'info', count: 4},
              {value: 'error', count: 3},
              {value: 'fatal', count: 1},
              {value: 'warn', count: 1},
            ],
          ],
        ] as const
      ).map(async ([where, key, values]) => {
        const found = await rpc.logs.attributes({where, until: settled, key})
        expect(found).toEqual({keys: [], values})
        expect(await rpc.logs.attributes({where: `(${where}) || false`, until: settled, key})).toEqual(found)
      }),
    )

    expect(await engine.rpc.call('insights-reader', 'errors', {where: `${ours} && level == "error"`})).toEqual({
      level: 'info',
      events: [
        expect.objectContaining({message: 'string error'}),
        expect.objectContaining({message: 'object error'}),
        expect.objectContaining({message: 'checkout failed'}),
      ],
      groups: [],
      next: null,
    })
    expect(await engine.rpc.call('insights-reader', 'failures', {})).toEqual(
      await rpc.logs.attributes({where: 'level == "error" && source == "client"', key: 'message'}),
    )
    expect(await engine.rpc.call('insights-reader', 'seen', {message: 'Event alpha'})).toEqual([
      expect.objectContaining({service, level: 'info', data: {kind: 'request', http: {method: 'GET'}}}),
    ])
    await rpc.logs.setLevel({level: 'debug', scope: 'widget'})
    expect(await engine.rpc.call('insights-reader', 'level', {})).toEqual({engine: 'info', widget: 'debug'})

    const database = new DatabaseSync(join(concivStateDir(engine.root), 'conciv.db'))
    database
      .prepare(
        "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 200001) INSERT INTO log_events (id, timestamp, level, service, environment, created_at) SELECT 'broad-' || i, ?, 'info', 'broad', 'local', ? FROM n",
      )
      .run(stamp(0), new Date().toISOString())
    database.close()
    expect((await rpc.logs.query({where: 'service == "broad"', groupBy: ['level']})).groups).toEqual([
      {keys: {level: 'info'}, bucket: null, count: 200001},
    ])
    const tooBroad = {
      code: 'LOGS_TOO_BROAD',
      data: {fix: 'narrow it with level, service, source, sessionId or a shorter since/until'},
    }
    await expect(rpc.logs.query({where: 'service == "broad" || false', groupBy: ['level']})).rejects.toMatchObject(
      tooBroad,
    )
    await expect(rpc.logs.attributes({where: 'service == "broad" || false'})).rejects.toMatchObject(tooBroad)
    await expect(rpc.logs.query({where: 'message.contains("zzz")'})).rejects.toMatchObject(tooBroad)

    await engine.restart()
    const spans = collector.spans()
    expect(spans.find((span) => span.name === 'core.logs.cleanup')).toMatchObject({attributes: {deleted: 0}})
    const unevaluable = findSpan(spans, 'core.logs.query', textStatus)
    expect(unevaluable).toMatchObject({
      attributes: {where: textStatus, limit: 200, complete: false, pushed: 'service'},
    })
    expect(spanUnder(spans, unevaluable, 'core.logs.checkScanCap')).toMatchObject({attributes: {count: 10}})
    expect(spanUnder(spans, unevaluable, 'core.logs.readRows')).toMatchObject({
      attributes: {scanned: 10, matched: 0, skipped: 10},
    })
    const pushed = findSpan(spans, 'core.logs.query', 'service == "broad"')
    expect(pushed).toMatchObject({attributes: {complete: true, pushed: 'service', groupBy: 'level'}})
    expect(spanUnder(spans, pushed, 'core.logs.readGroups')).toMatchObject({attributes: {groups: 1}})
    expect(spanUnder(spans, pushed, 'core.logs.scan')).toBeUndefined()
    const broad = findSpan(spans, 'core.logs.query', 'service == "broad" || false')
    expect(broad).toMatchObject({failed: true, attributes: {complete: false, pushed: '', groupBy: 'level'}})
    expect(spanUnder(spans, broad, 'core.logs.checkScanCap')).toMatchObject({
      failed: true,
      attributes: {count: expect.toSatisfy((count: number) => count > 200_000)},
    })
    expect(findSpan(spans, 'core.logs.attributes', 'service == "broad" || false')).toMatchObject({failed: true})
    expect(spanUnder(spans, findSpan(spans, 'core.logs.query', clientRows), 'core.logs.readGroups')).toMatchObject({
      attributes: {counted: 1, groups: 1},
    })
    expect(spanUnder(spans, findSpan(spans, 'core.logs.query', scannedRows), 'core.logs.readGroups')).toMatchObject({
      attributes: {counted: 9, groups: 1},
    })
    expect(
      spanUnder(spans, findSpan(spans, 'core.logs.attributes', clientRows), 'core.logs.countAttributes'),
    ).toMatchObject({attributes: {counted: 1}})
  })
})
