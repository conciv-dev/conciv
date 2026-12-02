import {describe, expect} from 'vitest'
import {test} from '../utils/engine-test.js'

describe('settings', () => {
  test.for(['shortcuts/keys', 'shortcuts:keys'])(
    'the engine refuses the namespace %s',
    async (namespace, {createEngine}) => {
      const engine = await createEngine()

      await expect(engine.setting({scope: 'project', namespace, key: 'send', value: 'Enter'})).rejects.toMatchObject({
        code: 'BAD_REQUEST',
        data: {
          issues: [
            expect.objectContaining({
              message: 'a settings namespace is one file name inside the settings folder, without / \\ : or ?',
            }),
          ],
        },
      })
    },
  )
})

describe('the log level setting', () => {
  test("the saved log level applies at once, the project's beats the global one, an agent's change is temporary, the level survives a restart, and logs.setLevel saves it for both sides while a one-side setLevel is temporary", async ({
    createEngine,
    connect,
  }) => {
    const engine = await createEngine()
    const levels = await connect(engine).logs.level()
    expect((await levels.next()).value).toEqual({engine: 'off', widget: 'off', dropped: 0})

    await engine.setting({scope: 'global', namespace: 'conciv', key: 'logLevel', value: 'info'})
    expect((await levels.next()).value).toEqual({engine: 'info', widget: 'info', dropped: 0})

    await engine.setting({scope: 'project', namespace: 'conciv', key: 'logLevel', value: 'warn'})
    expect((await levels.next()).value).toEqual({engine: 'warn', widget: 'warn', dropped: 0})

    expect(await engine.session.tool('set_log_level').call({level: 'debug', scope: 'engine'})).toEqual({
      engine: 'debug',
      widget: 'warn',
    })
    expect((await levels.next()).value).toEqual({engine: 'debug', widget: 'warn', dropped: 0})
    expect((await connect(engine).settings.all({scope: 'project', namespace: 'conciv'})).value).toEqual({
      logLevel: 'warn',
    })
    await levels.return()

    await engine.restart()
    const restarted = connect(engine)
    const afterRestart = await restarted.logs.level()
    expect((await afterRestart.next()).value).toEqual({engine: 'warn', widget: 'warn', dropped: 0})
    await afterRestart.return()

    expect(await restarted.logs.setLevel({level: 'debug', scope: 'all'})).toEqual({
      engine: 'debug',
      widget: 'debug',
      dropped: 0,
    })
    expect((await restarted.settings.all({scope: 'project', namespace: 'conciv'})).value).toEqual({logLevel: 'debug'})

    expect(await restarted.logs.setLevel({level: 'trace', scope: 'widget'})).toEqual({
      engine: 'debug',
      widget: 'trace',
      dropped: 0,
    })
    expect((await restarted.settings.all({scope: 'project', namespace: 'conciv'})).value).toEqual({logLevel: 'debug'})
  })
})
