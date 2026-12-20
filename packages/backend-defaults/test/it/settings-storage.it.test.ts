import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {describe, expect} from 'vitest'
import {Effect, Stream} from 'effect'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {settingsOnDisk, type SettingsFile, type SettingsLocations} from '../../src/engine/settings/settings-storage.js'
import {test} from '../utils/engine-parts.js'

describe('settings', () => {
  const value = (file: SettingsFile): Promise<Record<string, unknown>> =>
    Effect.runPromise(file.read.pipe(Effect.map((snapshot) => snapshot.value)))

  test('a value set in each scope is read back after the storage opens again, and an edit on disk arrives', async ({
    settingsStorage,
  }) => {
    const root = tempDir('settings-')
    const folders = {global: join(root, 'home'), project: join(root, 'project')}
    const locations: SettingsLocations = settingsOnDisk(folders)
    const first = await settingsStorage(locations)
    await Effect.runPromise(
      first.settings.file('global', 'theme').pipe(Effect.flatMap((file) => file.set('mode', 'dark'))),
    )
    await Effect.runPromise(
      first.settings.file('project', 'shortcuts').pipe(Effect.flatMap((file) => file.set('send', 'Enter'))),
    )
    await first.close()

    const second = await settingsStorage(settingsOnDisk(folders))
    const theme = await Effect.runPromise(second.settings.file('global', 'theme'))
    const shortcuts = await Effect.runPromise(second.settings.file('project', 'shortcuts'))

    expect(await value(theme)).toEqual({mode: 'dark'})
    expect(await value(shortcuts)).toEqual({send: 'Enter'})

    const snapshots = (await Effect.runPromise(Stream.toAsyncIterableEffect(theme.changes)))[Symbol.asyncIterator]()
    const opening = (await snapshots.next()).value
    expect(opening).toMatchObject({value: {mode: 'dark'}})
    const edited = snapshots.next()
    const path = join(folders.global, 'settings', 'theme.json')
    await writeFile(path, '{"mode": "light"}\n', 'utf8')
    await second.emit({path, type: 'update'})

    const reloaded = (await edited).value
    expect(reloaded).toMatchObject({generation: opening.generation, value: {mode: 'light'}})
    expect(reloaded.version).toBeGreaterThan(opening.version)
    expect(await value(theme)).toEqual({mode: 'light'})

    const written = await Effect.runPromise(theme.set('mode', 'dusk'))
    expect(written).toMatchObject({generation: opening.generation, value: {mode: 'dusk'}})
    expect(written.version).toBeGreaterThan(reloaded.version)

    const fresh = tempDir('settings-fresh-')
    const absent = await settingsStorage(settingsOnDisk({global: join(fresh, 'home'), project: join(fresh, 'project')}))
    const conciv = await Effect.runPromise(absent.settings.file('project', 'conciv'))
    expect(await value(conciv)).toEqual({})

    const made = (await Effect.runPromise(Stream.toAsyncIterableEffect(conciv.changes)))[Symbol.asyncIterator]()
    expect((await made.next()).value).toMatchObject({value: {}})
    const created = made.next()
    const concivPath = join(fresh, 'project', 'settings', 'conciv.json')
    await writeFile(concivPath, '{"chatWidth": "centered"}\n', 'utf8')
    await absent.emit({path: concivPath, type: 'create'})

    expect((await created).value).toMatchObject({value: {chatWidth: 'centered'}})
    expect(await value(conciv)).toEqual({chatWidth: 'centered'})

    const brokenPath = join(fresh, 'project', 'settings', 'broken.json')
    await writeFile(brokenPath, '{', 'utf8')
    const broken = await Effect.runPromise(absent.settings.file('project', 'broken'))
    await expect(Effect.runPromise(broken.read)).rejects.toThrow()
    expect(broken.current().value).toEqual({})
    const repaired = (await Effect.runPromise(Stream.toAsyncIterableEffect(broken.changes)))[Symbol.asyncIterator]()
    expect((await repaired.next()).value).toMatchObject({value: {}})
    const healthy = repaired.next()
    await writeFile(brokenPath, '{"inspectable": true}\n', 'utf8')
    await absent.emit({path: brokenPath, type: 'update'})

    expect((await healthy).value).toMatchObject({value: {inspectable: true}})
    expect(await value(broken)).toEqual({inspectable: true})
  })
})
