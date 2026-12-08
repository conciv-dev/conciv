import {ConfigProvider} from 'effect'
import {describe, expect} from 'vitest'
import {test} from '../utils/engine-parts.js'
import {resolveHarnessModels} from '@conciv/harness'
import {codex} from '@conciv/harness/codex'
import {log} from '@internal/log'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {makeApp, withSavedModels} from '../../src/engine/app.js'
import {resolveConfig} from '../../src/engine/config.js'
import {makeMaker} from '@conciv/protocol/schema/identifier'
import {linesRuntime} from '../utils/runtime.js'

describe('the saved model list', () => {
  test('a model probe that fails after a good listing keeps answering the last good list, across restarts, and logs the failed refresh on its harness.models-refresh event, the error carrying the sentence and the failure of the CLI as its cause', async ({
    unitsRuntime: units,
  }) => {
    const stateDir = tempDir('saved-models-')
    const signal = new AbortController().signal
    const adapter = codex(ConfigProvider.fromEnvRecord({CODEX_HOME: tempDir('codex-home-')}), log)
    const listed = [{id: 'gpt-5.6-sol', name: 'GPT 5.6 Sol'}]
    const signedOut = () => Promise.reject(new Error('the CLI is signed out'))
    const unlogged = linesRuntime()

    const first = await withSavedModels({...adapter, models: () => Promise.resolve(listed)}, stateDir, signal, unlogged)
    await expect(resolveHarnessModels(first.harness, {signal})).resolves.toEqual(listed)
    await first.settled()

    const failing = await withSavedModels({...adapter, models: signedOut}, stateDir, signal, units.runtime)
    await expect(resolveHarnessModels(failing.harness, {signal})).resolves.toEqual(listed)
    await failing.settled()
    await expect
      .poll(() => units.events)
      .toEqual([
        expect.objectContaining({
          action: 'harness.models-refresh',
          level: 'error',
          harness: adapter.id,
          error: expect.objectContaining({
            message: '[core] the model list could not be refreshed',
            cause: expect.objectContaining({message: 'the CLI is signed out'}),
          }),
        }),
      ])

    const afterFailure = await withSavedModels({...adapter, models: signedOut}, stateDir, signal, unlogged)
    await expect(resolveHarnessModels(afterFailure.harness, {signal})).resolves.toEqual(listed)
    await afterFailure.settled()
  })

  test('the engine lists no harness models when it starts', async () => {
    const adapter = codex(ConfigProvider.fromEnvRecord({CODEX_HOME: tempDir('codex-home-')}), log)
    const listed = [{id: 'gpt-5.6-sol', name: 'GPT 5.6 Sol'}]
    const listings: string[] = []
    const recorded = {
      ...adapter,
      models: () => {
        listings.push('listing')
        return Promise.resolve(listed)
      },
    }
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
    })
    await made.awaitActivation()
    await made.dispose()
    expect(listings).toEqual([])
  })
})
