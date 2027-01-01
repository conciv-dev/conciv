import {z} from 'zod'
import {onTestFinished, describe} from 'vitest'
import {IR} from '@tanstack/db'
import {sumBy, uniq} from 'es-toolkit'
import {logsWhere} from '../../src/logs-where.js'
import {browserClient, test, TestLLM} from '@conciv/backend-test-utils'

describe('the insights engine part answers from the store and keeps watched views live', () => {
  test('totals equal their buckets, rows page once, a written error upserts only the open bucket, identical watches share a key, run and session changes arrive as rows, a session that never ran is left out titled or not while the session the user is in stays listed after its terminal opens, an unrenewed lease is dropped while a renewed one is kept, and a TanStack DB where reaches the engine as one CEL where that hides the engine and dev server plumbing unless asked', async ({
    createEngine,
    expect,
  }) => {
    const plugins = ['@conciv/plugin-insights']

    const MINUTE = 60_000

    const Tile = z.object({value: z.number(), spark: z.array(z.number())})

    const Overview = z.object({cost: Tile, runs: Tile, failedRuns: Tile, errors: Tile})

    const SeriesRow = z.object({id: z.string(), bucket: z.number(), group: z.string(), value: z.number()})

    const Series = z.object({buckets: z.array(z.number()), rows: z.array(SeriesRow)})

    const RowsPage = z.object({events: z.array(z.object({id: z.string()})), next: z.string().nullable()})

    const MessagesPage = z.object({events: z.array(z.object({message: z.string().nullable()}))})

    const QUOTED = 'said "hi" \\ then\nleft'

    const RunsPage = z.object({
      runs: z.array(z.object({runId: z.string(), status: z.string(), startedAt: z.number()})),
      next: z.string().nullable(),
    })

    const SessionsPage = z.object({
      sessions: z.array(z.object({id: z.string(), running: z.boolean(), lastRunAt: z.number().nullable()})),
      next: z.string().nullable(),
    })

    const Watched = z.object({key: z.string(), rows: z.array(SeriesRow)})

    const WatchedTotals = z.object({
      key: z.string(),
      rows: z.array(z.object({id: z.string(), group: z.string(), value: z.number()})),
    })

    const Results = z.object({key: z.string(), upserts: z.array(SeriesRow), deletes: z.array(z.string())})

    function iso(time: number): string {
      return new Date(time).toISOString()
    }

    function total(rows: readonly z.infer<typeof SeriesRow>[], group?: string): number {
      return sumBy(
        rows.filter((row) => group === undefined || row.group === group),
        (row) => row.value,
      )
    }

    type ErrorEvent = {level: 'error'; timestamp: string; service: string; fields: {message: string}}

    function errorEvent(time: number, service: string, message: string): ErrorEvent {
      return {level: 'error', timestamp: iso(time), service, fields: {message}}
    }

    const engine = await createEngine({logLevel: 'info'}, {plugins})
    const engineConnection = browserClient(engine.address.apiBase, {token: engine.address.token})
    onTestFinished(engineConnection.close)
    const client = engineConnection.rpc
    const scope = {range: '1h'}

    const settled = (status: string) =>
      engine.event('rpc.insights.rowChanged', {data: {table: 'runs', upsert: {sessionId: engine.session.id, status}}})
    const completed = await settled('completed')
    await engine.reply(TestLLM.text('First answer'))
    await engine.session.send('one')
    await completed.arrived
    const failed = await settled('failed')
    await engine.reply(TestLLM.failAfter(new Error('the model is down')))
    await expect(engine.session.send('two')).rejects.toThrow('the model is down')
    await failed.arrived
    const now = Date.now()
    await client.logs.write({
      events: [
        errorEvent(now - 20 * MINUTE, 'checkout', 'charge failed 1'),
        errorEvent(now - 20 * MINUTE - 1000, 'checkout', 'charge failed 2'),
        errorEvent(now - 20 * MINUTE - 2000, 'checkout', 'charge failed 3'),
        errorEvent(now - 40 * MINUTE, 'search', 'index missing'),
        {level: 'info', timestamp: iso(now - 10 * MINUTE), service: 'checkout', fields: {message: 'charged'}},
        {level: 'info', timestamp: iso(now - 10 * MINUTE), service: 'search', fields: {message: QUOTED}},
        {
          level: 'info',
          timestamp: iso(now - 5 * MINUTE),
          service: 'vite',
          fields: {message: 'rpc checkout.lookup', rpc: {method: 'checkout.lookup'}},
        },
        ...['script', 'other', 'fetch'].map((initiatorType) => ({
          level: 'info' as const,
          timestamp: iso(now - 5 * MINUTE),
          service: 'vite',
          fields: {kind: 'request', message: `${initiatorType} /src/cart.ts`, initiatorType},
        })),
      ],
    })

    const overview = Overview.parse(await engine.rpc.call('insights', 'overview', scope))
    const cost = Series.parse(await engine.rpc.call('insights', 'series', {scope, chart: 'cost'}))
    const runs = Series.parse(await engine.rpc.call('insights', 'series', {scope, chart: 'runs'}))
    const errors = Series.parse(await engine.rpc.call('insights', 'series', {scope, chart: 'errorsByService'}))
    expect(overview.runs.value).toBe(2)
    expect(overview.failedRuns.value).toBe(1)
    expect(overview.runs.value).toBe(total(runs.rows))
    expect(overview.failedRuns.value).toBe(total(runs.rows, 'failed'))
    expect(overview.cost.value).toBe(total(cost.rows))
    expect(overview.errors.value).toBe(total(errors.rows))
    expect(total(errors.rows, 'checkout')).toBe(3)
    expect(total(errors.rows, 'search')).toBe(1)
    expect(overview.errors.spark).toHaveLength(12)
    const totals = WatchedTotals.parse(await engine.rpc.call('insights', 'watch', {view: {kind: 'services', scope}}))
    expect(totals.rows).toEqual([
      {id: 'checkout', group: 'checkout', value: total(errors.rows, 'checkout')},
      {id: 'search', group: 'search', value: total(errors.rows, 'search')},
    ])
    expect(errors.buckets).toHaveLength(12)
    const first = errors.buckets[0]
    expect(cost.rows.filter((row) => row.bucket === first)).toEqual([
      {id: `${first}|cost`, bucket: first, group: 'cost', value: 0},
    ])
    expect(errors.rows.filter((row) => row.bucket === first && row.group === 'checkout')).toEqual([
      {id: `${first}|checkout`, bucket: first, group: 'checkout', value: 0},
    ])

    const readPages = async (cursor: string | undefined, seen: string[]): Promise<string[]> => {
      const page = RowsPage.parse(
        await engine.rpc.call('insights', 'rows', {scope, where: 'service == "checkout"', limit: 2, cursor}),
      )
      const ids = [...seen, ...page.events.map((event) => event.id)]
      return page.next === null ? ids : readPages(page.next, ids)
    }
    const ids = await readPages(undefined, [])
    expect(ids).toHaveLength(4)
    expect(uniq(ids)).toHaveLength(4)
    const field = (name: string) => new IR.PropRef([name])
    const value = (literal: unknown) => new IR.Value(literal)
    const call = (name: string, ...args: IR.BasicExpression[]) => new IR.Func<boolean>(name, args)
    const readMessages = async (where: IR.BasicExpression<boolean>, plumbing: boolean) => {
      const page = MessagesPage.parse(
        await engine.rpc.call('insights', 'rows', {scope, where: logsWhere(where, plumbing), limit: 50}),
      )
      return page.events.map((event) => event.message).toSorted()
    }
    const recentFailures = call(
      'and',
      call('in', field('service'), value(['checkout', 'search'])),
      call('not', call('eq', field('level'), value('info'))),
      call('gte', field('timestamp'), value(iso(now - 30 * MINUTE))),
    )
    expect(await readMessages(recentFailures, false)).toEqual(['charge failed 1', 'charge failed 2', 'charge failed 3'])
    const patterns = call(
      'or',
      call('ilike', field('message'), value('%CHARGE FAILED _')),
      call('like', field('message'), value('index%')),
      call('eq', field('message'), value(QUOTED)),
    )
    expect(await readMessages(patterns, true)).toEqual([
      'charge failed 1',
      'charge failed 2',
      'charge failed 3',
      'index missing',
      QUOTED,
    ])
    const devServer = call('eq', field('service'), value('vite'))
    expect(await readMessages(devServer, false)).toEqual(['fetch /src/cart.ts'])
    expect(await readMessages(devServer, true)).toEqual([
      'fetch /src/cart.ts',
      'other /src/cart.ts',
      'rpc checkout.lookup',
      'script /src/cart.ts',
    ])
    const firstRun = RunsPage.parse(await engine.rpc.call('insights', 'runs', {scope, limit: 1}))
    const secondRun = RunsPage.parse(
      await engine.rpc.call('insights', 'runs', {scope, limit: 1, cursor: firstRun.next ?? undefined}),
    )
    expect([...firstRun.runs, ...secondRun.runs].map((run) => run.status).toSorted()).toEqual(['completed', 'failed'])
    expect(secondRun.next).toBeNull()
    const listed = SessionsPage.parse(await engine.rpc.call('insights', 'sessions', {limit: 10}))
    expect(listed.sessions.find((session) => session.id === engine.session.id)).toMatchObject({
      running: false,
      lastRunAt: Math.max(...[...firstRun.runs, ...secondRun.runs].map((run) => run.startedAt)),
    })

    const other = await engine.newSession()
    const runChanged = await engine.event('rpc.insights.rowChanged', {
      data: {table: 'runs', upsert: {sessionId: other.id, status: 'completed'}},
    })
    await engine.reply(TestLLM.text('Third answer'))
    await other.send('three')
    expect((await runChanged.arrived).data).toMatchObject({table: 'runs', upsert: {sessionId: other.id}})
    const sessionChanged = await engine.event('rpc.insights.rowChanged', {
      data: {table: 'sessions', upsert: {id: engine.session.id, title: 'Checkout errors'}},
    })
    await client.sessions.rename({sessionId: engine.session.id, title: 'Checkout errors'})
    expect((await sessionChanged.arrived).data).toMatchObject({
      table: 'sessions',
      upsert: {id: engine.session.id, title: 'Checkout errors'},
    })
    await engine.newSession('Never ran')
    await engine.newSession()
    const active = SessionsPage.parse(await engine.rpc.call('insights', 'sessions', {limit: 10}))
    expect(active.sessions.map((session) => session.id).toSorted()).toEqual([engine.session.id, other.id].toSorted())

    const held = await createEngine(
      {logLevel: 'info'},
      {plugins, clock: 'test', harnesses: [{id: 'claude', sessions: [], terminal: true}]},
    )
    const heldConnection = browserClient(held.address.apiBase, {token: held.address.token})
    onTestFinished(heldConnection.close)
    const heldClient = heldConnection.rpc
    await heldClient.experimental.persistentPty.create({sessionId: held.session.id})
    const inSession = SessionsPage.parse(
      await held.rpc.call('insights', 'sessions', {limit: 10, current: held.session.id}),
    )
    expect(inSession.sessions.map((session) => session.id)).toEqual([held.session.id])
    await heldClient.logs.write({events: [errorEvent(-20 * MINUTE, 'checkout', 'charge failed long ago')]})
    const view = {kind: 'series', scope, chart: 'errorsByService'}
    const watched = Watched.parse(await held.rpc.call('insights', 'watch', {view}))
    const again = Watched.parse(
      await held.rpc.call('insights', 'watch', {view: {chart: 'errorsByService', scope, kind: 'series'}}),
    )
    expect(again).toEqual(watched)
    const open = Math.max(...watched.rows.map((row) => row.bucket))
    const before = watched.rows.find((row) => row.id === `${open}|checkout`)?.value ?? 0
    const results = await held.event('rpc.insights.results', {data: {key: watched.key}})
    await heldClient.logs.write({events: [errorEvent(open, 'checkout', 'charge failed again')]})
    expect(Results.parse((await held.clock.advance(results.arrived)).data)).toEqual({
      key: watched.key,
      upserts: [{id: `${open}|checkout`, bucket: open, group: 'checkout', value: before + 1}],
      deletes: [],
    })
    const Unwatched = z.object({watched: z.boolean()})
    const advanceSeconds = (seconds: number) =>
      Array.from({length: seconds / 2}).reduce<Promise<void>>(
        (previous) => previous.then(() => held.clock.drain()),
        Promise.resolve(),
      )
    const renewed = Watched.parse(await held.rpc.call('insights', 'watch', {view}))
    await advanceSeconds(32)
    expect(Watched.parse(await held.rpc.call('insights', 'watch', {view})).key).toBe(renewed.key)
    await advanceSeconds(32)
    expect(Unwatched.parse(await held.rpc.call('insights', 'unwatch', {key: renewed.key}))).toEqual({watched: true})
    const stale = Watched.parse(
      await held.rpc.call('insights', 'watch', {
        view: {kind: 'series', scope: {range: '15m'}, chart: 'errorsByService'},
      }),
    )
    await advanceSeconds(62)
    expect(Unwatched.parse(await held.rpc.call('insights', 'unwatch', {key: stale.key}))).toEqual({watched: false})
  })
})
