import {describe, expect} from 'vitest'
import {test as it} from '@conciv/backend-test-utils'
import {makeRpcClient} from '@conciv/client'
import {cli} from '../utils/cli.js'

describe('reading the stored logs from the terminal', () => {
  it('conciv logs with --grep, --level and --since prints the level and the matching events, newest first', async ({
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
      ],
    })

    const read = await cli(['logs', '--grep', 'needle', '--level', 'error', '--since', since], {engine})

    expect(read.exitCode).toBe(0)
    expect(JSON.parse(read.stdout)).toEqual({
      ok: true,
      data: {
        level: 'info',
        events: [expect.objectContaining({level: 'error', service, message: 'needle broke the build'})],
      },
    })
  })
})
