import {describe} from 'vitest'
import {makeRpcClient} from '@conciv/client'
import {test} from '../utils/engine-test.js'
import {TestLLM} from '../utils/engine.js'

describe('the engine logs in units', () => {
  test('a start, an rpc call, a plugin activation, a background job and a chat turn store only rpc events, named units and the lines of the places that stay outside units, each message a constant sentence', async ({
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
      expect.arrayContaining(['engine.start', 'plugins.activate', 'job.codemode', 'chat.turn']),
    )
    expect(rows.filter((row) => row.rpc !== undefined).map((row) => row.message)).toEqual(
      expect.arrayContaining(['rpc auth.issueCode', 'rpc chat.send']),
    )
    expect(rows.filter((row) => row.action === undefined && row.rpc === undefined).map((row) => row.message)).toEqual(
      [],
    )
    expect(rows.filter((row) => renderedData.test(row.message)).map((row) => row.message)).toEqual([])
  })
})
