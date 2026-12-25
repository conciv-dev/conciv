import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {describe} from 'vitest'
import {makeRpcClient} from '@conciv/client'
import {TRUSTED_BROWSERS_FILE} from '@conciv/home/engine-trust'
import {concivStateDir} from '@conciv/home/state-dir'
import {test} from '../utils/engine-test.js'
import {TestLLM} from '../utils/engine.js'

describe('the engine logs in units', () => {
  test('a start, an rpc call, a plugin activation with a unit of the plugin named after it, a background job and a chat turn store only rpc events, named units and the lines of the places that stay outside units, each message a constant sentence, a handled event whose handler logs nothing stores no row while one that logs a line stores its unit with the line, the logs cleanup runs once at start, a watcher callback the start registered stores its line on its own unit after the start ended, the level the test pins outranks a CONCIV_LOG_LEVEL set in the shell, and an engine that pins no level logs at the level the shell asks for', async ({
    createEngine,
    expect,
  }) => {
    const shellLogLevel = process.env['CONCIV_LOG_LEVEL']
    process.env['CONCIV_LOG_LEVEL'] = 'error'
    const restoreShellLogLevel = (): void => {
      if (shellLogLevel === undefined) delete process.env['CONCIV_LOG_LEVEL']
      else process.env['CONCIV_LOG_LEVEL'] = shellLogLevel
    }
    const engine = await createEngine({
      logLevel: 'debug',
      plugins: ['./test/fixtures/plugins/greeter-effect', './test/fixtures/plugins/session-watcher'],
    }).finally(restoreShellLogLevel)
    const rpc = makeRpcClient(engine.address.apiBase, {token: engine.address.token})
    await rpc.auth.issueCode()
    await engine.reply(
      TestLLM.toolCall('c1', 'execute_typescript', {
        typescriptCode: "return await external_greet_effect({name: 'Ada'})",
      }),
      TestLLM.text('Greeted'),
    )
    await engine.session.send('Greet Ada')
    expect(await engine.session.tool('runs_heard').call({count: 2})).toEqual({
      heard: ['session.execution.started', 'session.execution.succeeded'],
    })
    const heard = await rpc.logs.tail({
      where: `message == "session-watcher.session.created" && data.sessionID != "${engine.session.id}"`,
    })
    const heardLogged = heard.next()
    const other = await engine.newSession('Second')
    expect((await heardLogged).value).toEqual(
      expect.objectContaining({
        level: 'info',
        data: expect.objectContaining({
          action: 'session-watcher.session.created',
          sessionID: other.id,
          requestLogs: [expect.objectContaining({level: 'info', message: 'the watcher heard a session'})],
        }),
      }),
    )
    await heard.return()

    const renderedData = /[{]|\[object|\b\w+=\S/
    const rows = (await rpc.logs.query({where: 'source == "engine"', limit: 2000})).events.map((row) => ({
      message: row.message ?? '',
      action: row.data?.['action'],
      rpc: row.data?.['rpc'],
    }))
    expect(rows.map((row) => row.action)).toEqual(
      expect.arrayContaining(['engine.start', 'plugins.activate', 'chat.turn', 'greeter-effect.ready']),
    )
    expect(rows.filter((row) => String(row.action).startsWith('session-watcher.session.execution'))).toEqual([])
    expect((await rpc.logs.query({where: 'message == "logs.cleanup"', limit: 10})).events).toEqual([
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'logs.cleanup',
          requestLogs: [
            expect.objectContaining({
              level: 'debug',
              message: '[logs] cleanup deleted the logs older than the retention',
            }),
          ],
        }),
      }),
    ])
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

    const trustChanged = await rpc.logs.tail({where: 'message == "login.trust-changed"'})
    const trustChangedLogged = trustChanged.next()
    await writeFile(join(concivStateDir(engine.root), TRUSTED_BROWSERS_FILE), 'not json')
    expect((await trustChangedLogged).value).toEqual(
      expect.objectContaining({
        level: 'error',
        error: expect.stringContaining('the trusted browsers file could not be read'),
      }),
    )
    await trustChanged.return()

    process.env['CONCIV_LOG_LEVEL'] = 'debug'
    const unpinned = await createEngine().finally(restoreShellLogLevel)
    const unpinnedRpc = makeRpcClient(unpinned.address.apiBase, {token: unpinned.address.token})
    await expect
      .poll(async () => (await unpinnedRpc.logs.query({where: 'message == "logs.cleanup"', limit: 10})).events)
      .toEqual([
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'logs.cleanup',
            requestLogs: [
              expect.objectContaining({
                level: 'debug',
                message: '[logs] cleanup deleted the logs older than the retention',
              }),
            ],
          }),
        }),
      ])
  })
})
