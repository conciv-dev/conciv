import {join} from 'node:path'
import {describe, expect} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {settingsOnDisk} from '../../src/engine/settings/settings-storage.js'
import {test} from '../utils/engine-parts.js'

describe('settings', () => {
  test('a value set in each scope is read back after the storage opens again', async ({settingsStorage}) => {
    const root = tempDir('settings-')
    const folders = {global: join(root, 'home'), project: join(root, 'project')}
    const first = settingsStorage(settingsOnDisk(folders))
    await (await first.file('global', 'theme')).set('mode', 'dark')
    await (await first.file('project', 'shortcuts')).set('send', 'Enter')
    await first.close()

    const second = settingsStorage(settingsOnDisk(folders))

    expect((await (await second.file('global', 'theme')).read()).value).toEqual({mode: 'dark'})
    expect((await (await second.file('project', 'shortcuts')).read()).value).toEqual({send: 'Enter'})
  })

  test('inspectable follows the config until a saved setting, project over global, says otherwise', async ({
    settingsStorage,
  }) => {
    const root = tempDir('settings-')
    const storage = settingsStorage(settingsOnDisk({global: join(root, 'home'), project: join(root, 'project')}))
    const unset = await storage.inspectable({})
    const configured = await storage.inspectable({inspectable: true})
    expect([unset(), configured()]).toEqual([false, true])

    await (await storage.file('global', 'conciv')).set('inspectable', false)
    expect([unset(), configured()]).toEqual([false, false])

    await (await storage.file('project', 'conciv')).set('inspectable', true)
    expect([unset(), configured()]).toEqual([true, true])
  })
})
