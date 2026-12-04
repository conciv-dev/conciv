import {describe, expect} from 'vitest'
import {test as it} from '@conciv/backend-test-utils'
import {makeRpcClient} from '@conciv/client'
import {cli} from '../utils/cli.js'

describe('reading the stored logs from the terminal', () => {
  it("conciv logs query reads a CEL predicate within a --since window that leaves out an older event, sorts and pages with --sort, --limit and --cursor, counts with --group-by and --bucket, lists a field's top values with fields --key, and a predicate cannot be followed", async ({
    createEngine,
  }) => {
    const service = 'cli-logs-journey'
    const engine = await createEngine({logLevel: 'info'})
    const rpc = makeRpcClient(engine.address.apiBase, {token: engine.address.token})
    const since = new Date(Date.now() - 60_000).toISOString()
    const earlier = new Date(Date.now() - 3_600_000).toISOString()
    await rpc.logs.write({
      events: [
        {level: 'error', timestamp: earlier, service, fields: {message: 'needle broke before'}},
        {level: 'error', timestamp: since, service, fields: {message: 'needle broke the build'}},
        {level: 'info', timestamp: since, service, fields: {message: 'needle was fine'}},
        {level: 'error', timestamp: since, service, fields: {message: 'haystack broke'}},
        {
          level: 'warn',
          timestamp: since,
          service,
          fields: {message: 'slow server call', plugin: 'tanstack', durationMs: 900},
        },
        {
          level: 'warn',
          timestamp: since,
          service,
          fields: {message: 'quick server call', plugin: 'tanstack', durationMs: 20},
        },
        {
          level: 'info',
          timestamp: since,
          service,
          fields: {message: 'slow page call', durationMs: 1200},
        },
      ],
    })

    const ours = `service == "${service}"`
    const read = await cli(['logs', 'query', `${ours} && level == "error"`, '--grep', 'NEEDLE', '--since', since], {
      engine,
    })

    expect(read.exitCode).toBe(0)
    expect(JSON.parse(read.stdout)).toEqual({
      ok: true,
      data: {
        level: 'info',
        events: [expect.objectContaining({level: 'error', service, message: 'needle broke the build'})],
        groups: [],
        next: null,
      },
    })

    const first = await cli(['logs', 'query', ours, '--sort', 'durationMs:desc', '--limit', '2'], {engine})
    const firstPage = JSON.parse(first.stdout)
    expect(firstPage).toMatchObject({
      ok: true,
      data: {events: [{message: 'slow page call'}, {message: 'slow server call'}], next: expect.any(String)},
    })
    const second = await cli(
      ['logs', 'query', ours, '--sort', 'durationMs:desc', '--limit', '2', '--cursor', firstPage.data.next],
      {
        engine,
      },
    )
    expect(JSON.parse(second.stdout)).toMatchObject({
      ok: true,
      data: {events: [{message: 'quick server call'}, {durationMs: null}], next: expect.any(String)},
    })

    const counted = await cli(['logs', 'query', ours, '--since', since, '--group-by', 'level', '--bucket', '1d'], {
      engine,
    })
    const day = `${since.slice(0, 10)}T00:00:00.000Z`
    expect(JSON.parse(counted.stdout)).toEqual({
      ok: true,
      data: {
        level: 'info',
        events: [],
        next: null,
        groups: [
          {keys: {level: 'error'}, bucket: day, count: 2},
          {keys: {level: 'info'}, bucket: day, count: 2},
          {keys: {level: 'warn'}, bucket: day, count: 2},
        ],
      },
    })

    const levels = await cli(['logs', 'fields', ours, '--key', 'level'], {engine})
    expect(JSON.parse(levels.stdout)).toEqual({
      ok: true,
      data: {
        keys: [],
        values: [
          {value: 'error', count: 3},
          {value: 'info', count: 2},
          {value: 'warn', count: 2},
        ],
      },
    })

    const followed = await cli(['logs', 'query', 'data.plugin == "tanstack"', '--follow'], {engine})

    expect(followed.exitCode).not.toBe(0)
    expect(JSON.parse(followed.stdout)).toEqual({
      ok: false,
      error: expect.objectContaining({kind: 'user', message: 'Unknown flag --follow for conciv logs query.'}),
    })
  })
})
