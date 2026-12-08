import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {describe} from 'vitest'
import {makeRpcClient} from '@conciv/client'
import {TRUSTED_BROWSERS_FILE} from '@conciv/home/engine-trust'
import {concivStateDir} from '@conciv/home/state-dir'
import {test} from '../utils/engine-test.js'
import {TestLLM} from '../utils/engine.js'

describe('the engine logs in units', () => {
  test('a start, an rpc call, a plugin activation with a unit of the plugin named after it, a background job and a chat turn store only rpc events, named units and the lines of the places that stay outside units, each message a constant sentence, and a watcher callback the start registered stores its line on its own unit after the start ended', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({logLevel: 'debug', plugins: ['./test/fixtures/plugins/greeter-effect']})
    const rpc = makeRpcClient(engine.address.apiBase, {token: engine.address.token})
    await rpc.auth.issueCode()
    await engine.reply(
      TestLLM.toolCall('c1', 'execute_typescript', {
        typescriptCode: "return await external_greet_effect({name: 'Ada'})",
      }),
      TestLLM.text('Greeted'),
    )
    await engine.session.send('Greet Ada')

    const renderedData = /[{]|\[object|\b\w+=\S/
    const rows = (await rpc.logs.query({where: 'source == "engine"', limit: 2000})).events.map((row) => ({
      message: row.message ?? '',
      action: row.data?.['action'],
      rpc: row.data?.['rpc'],
    }))
    expect(rows.map((row) => row.action)).toEqual(
      expect.arrayContaining(['engine.start', 'plugins.activate', 'job.codemode', 'chat.turn', 'greeter-effect.ready']),
    )
    const ready = await rpc.logs.query({where: 'message == "greeter-effect.ready"', limit: 10})
    expect(ready.events).toEqual([
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'greeter-effect.ready',
          requestLogs: [expect.objectContaining({level: 'info', message: 'greeter-effect is ready'})],
        }),
      }),
    ])
    expect(rows.filter((row) => row.rpc !== undefined).map((row) => row.message)).toEqual(
      expect.arrayContaining(['rpc auth.issueCode', 'rpc chat.send']),
    )
    expect(rows.filter((row) => row.action === undefined && row.rpc === undefined).map((row) => row.message)).toEqual(
      [],
    )
    expect(rows.filter((row) => renderedData.test(row.message)).map((row) => row.message)).toEqual([])

    await writeFile(join(concivStateDir(engine.root), TRUSTED_BROWSERS_FILE), 'not json')
    await expect
      .poll(async () => (await rpc.logs.query({where: 'message == "login.trust-changed"', limit: 10})).events)
      .toContainEqual(
        expect.objectContaining({
          level: 'error',
          error: expect.stringContaining('the trusted browsers file could not be read'),
        }),
      )
  })
})
