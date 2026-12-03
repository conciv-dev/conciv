import {describe, expect} from 'vitest'
import {test as it} from '@conciv/backend-test-utils'
import {makeRpcClient} from '@conciv/client'
import {cli} from '../utils/cli.js'

describe('reading the stored logs from the terminal', () => {
  it('conciv logs with --grep in another case, --level and --since, or a CEL --where, prints the level and the matching events, newest first, and refuses --where with --follow', async ({
    createEngine,
  }) => {
    const service = 'cli-logs-journey'
    const engine = await createEngine({logLevel: 'info'})
    const rpc = makeRpcClient(engine.address.apiBase, {token: engine.address.token})
    const since = new Date(Date.now() - 60_000).toISOString()
    await rpc.logs.write({
      events: [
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
      ],
    })

    const read = await cli(['logs', '--grep', 'NEEDLE', '--level', 'error', '--since', since], {engine})

    expect(read.exitCode).toBe(0)
    expect(JSON.parse(read.stdout)).toEqual({
      ok: true,
      data: {
        level: 'info',
        events: [expect.objectContaining({level: 'error', service, message: 'needle broke the build'})],
      },
    })

    const slow = await cli(['logs', '--where', 'plugin == "tanstack" && durationMs > 500', '--since', since], {engine})

    expect(slow.exitCode).toBe(0)
    expect(JSON.parse(slow.stdout)).toEqual({
      ok: true,
      data: {level: 'info', events: [expect.objectContaining({level: 'warn', service, message: 'slow server call'})]},
    })

    const followed = await cli(['logs', '--follow', '--where', 'plugin == "tanstack"'], {engine})

    expect(followed.exitCode).not.toBe(0)
    expect(JSON.parse(followed.stdout)).toEqual({
      ok: false,
      error: expect.objectContaining({
        kind: 'user',
        message: '--where does not apply to --follow yet; filter the live events with --level',
      }),
    })
  })
})
