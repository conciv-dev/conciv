import {ConfigProvider, Effect, Logger} from 'effect'
import {describe, expect, test} from 'vitest'
import {resolveHarnessModels} from '@conciv/harness'
import {codex} from '@conciv/harness/codex'
import {Plugin} from '@conciv/backend-plugin-api/effect'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {makeApp, withSavedModels} from '../../src/engine/app.js'
import {resolveConfig} from '../../src/engine/config.js'
import {makeMaker} from '@conciv/protocol/schema/identifier'

describe('the saved model list', () => {
  test('a model probe that fails after a good listing keeps answering the last good list, across restarts', async () => {
    const stateDir = tempDir('saved-models-')
    const signal = new AbortController().signal
    const adapter = codex(ConfigProvider.fromEnvRecord({CODEX_HOME: tempDir('codex-home-')}))
    const listed = [{id: 'gpt-5.6-sol', name: 'GPT 5.6 Sol'}]
    const signedOut = () => Promise.reject(new Error('the CLI is signed out'))
    const unlogged = {runFork: () => undefined}

    const first = await withSavedModels({...adapter, models: () => Promise.resolve(listed)}, stateDir, signal, unlogged)
    await expect(resolveHarnessModels(first.harness, {signal})).resolves.toEqual(listed)
    await first.settled()

    const forked: Effect.Effect<void>[] = []
    const failing = await withSavedModels({...adapter, models: signedOut}, stateDir, signal, {
      runFork: (effect) => forked.push(effect),
    })
    await expect(resolveHarnessModels(failing.harness, {signal})).resolves.toEqual(listed)
    const logged: unknown[] = []
    await Effect.runPromise(
      Effect.all(forked, {discard: true}).pipe(
        Effect.provide(Logger.layer([Logger.make(({message}) => logged.push(message))])),
      ),
    )
    expect(logged).toEqual([
      [
        '[core] the model list could not be refreshed',
        {harness: adapter.id, error: new Error('the CLI is signed out')},
      ],
    ])
    await failing.settled()

    const afterFailure = await withSavedModels({...adapter, models: signedOut}, stateDir, signal, unlogged)
    await expect(resolveHarnessModels(afterFailure.harness, {signal})).resolves.toEqual(listed)
    await afterFailure.settled()
  })

  test('the engine lists no harness models when it starts', async () => {
    const adapter = codex(ConfigProvider.fromEnvRecord({CODEX_HOME: tempDir('codex-home-')}))
    const listed = [{id: 'gpt-5.6-sol', name: 'GPT 5.6 Sol'}]
    const engineStarted: string[] = []
    const activated = Promise.withResolvers<void>()
    const recorded = {
      ...adapter,
      models: () => {
        engineStarted.push('listing')
        return Promise.resolve(listed)
      },
    }
    const activationRecorder = Plugin.define({
      id: 'activation-recorder',
      effect: () =>
        Effect.sync(() => {
          engineStarted.push('activated')
          activated.resolve()
        }),
    })
    const root = tempDir('app-root-')
    const configProvider = ConfigProvider.fromEnvRecord({CODEX_HOME: tempDir('codex-home-')})
    const made = await makeApp({
      cfg: resolveConfig({stateRoot: root}, root, configProvider),
      cwd: root,
      home: tempDir('app-home-'),
      configProvider,
      openInEditor: () => {},
      harness: recorded,
      harnesses: [recorded],
      ids: makeMaker(),
      plugins: [activationRecorder],
    })
    await activated.promise
    expect(engineStarted).toEqual(['activated'])
    await made.dispose()
  })
})
