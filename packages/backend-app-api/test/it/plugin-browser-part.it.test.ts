import {mkdirSync, symlinkSync, writeFileSync} from 'node:fs'
import path from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {Effect, Fiber, Layer, Stream} from 'effect'
import {describe, expect, it} from 'vitest'
import {EffectFlock, FSUtil, Global, ManagedPolicy, Npm, Watcher} from '../../src/backend-app-api.js'
import * as PluginModule from '../../src/core/plugin/module.js'

describe('a local plugin whose browser part is a plugin-experimental.tsx', () => {
  it('the engine builds it with no build step, rebuilds it on an edit, names the file and line of an error, and a prebuilt file wins', async () => {
    const root = tempDir('conciv-browser-part-')
    const pluginApi = path.dirname(fileURLToPath(import.meta.resolve('@conciv/frontend-plugin-api/package.json')))
    mkdirSync(path.join(root, 'node_modules/@conciv'), {recursive: true})
    symlinkSync(pluginApi, path.join(root, 'node_modules/@conciv/frontend-plugin-api'), 'dir')
    const folder = path.join(root, 'conciv/plugins/project-version')
    mkdirSync(folder, {recursive: true})
    const panel = (label: string) =>
      `import {Plugin} from '@conciv/frontend-plugin-api'\n\nexport default Plugin.define({\n  setup() {\n    return () => <button onClick={() => void import('./details.js')}>${label}</button>\n  },\n})\n`
    const services = Layer.mergeAll(
      Watcher.testLayer,
      Layer.succeed(ManagedPolicy.ConfiguredPolicies, []),
      Npm.layer.pipe(
        Layer.provide(EffectFlock.layer),
        Layer.provide(
          Global.layerWith({
            cache: path.join(root, 'cache'),
            config: root,
            state: path.join(root, 'state'),
            log: path.join(root, 'log'),
          }),
        ),
        Layer.provide(FSUtil.layer),
        Layer.provide(NodeFileSystem.layer),
      ),
    )
    const entry = path.join(folder, 'plugin-experimental.tsx')
    writeFileSync(path.join(folder, 'details.tsx'), `export default function Details() {\n  return <p>1.0.0</p>\n}\n`)
    writeFileSync(entry, panel('Open the version'))
    const operation = {type: 'add' as const, target: folder, options: {}}

    await Effect.runPromise(
      Effect.gen(function* () {
        const modules = yield* PluginModule.make()
        const watcher = yield* Watcher.Test
        const part = Effect.fn(function* () {
          const loaded = yield* modules.load(operation)
          return 'experimental' in loaded ? loaded.experimental : undefined
        })

        const first = yield* part()
        expect(first?.file).toBe(pathToFileURL(path.join(folder, 'plugin-experimental.cjs')).href)
        expect(first?.code).toContain('Open the version')
        expect(first?.code).toContain('solid-js/web')
        const [details] = first?.chunks.files ?? []
        expect(details?.[0]).toMatch(/^details-.+\.cjs$/)
        expect(details?.[1].code).toContain('1.0.0')
        expect(yield* watcher.subscriptions()).toContainEqual({path: folder, type: 'directory'})

        const changed = yield* modules
          .changes()
          .pipe(Stream.take(1), Stream.runDrain, Effect.forkScoped({startImmediately: true}))
        writeFileSync(entry, panel('Show the version'))
        yield* watcher.emit({path: entry, type: 'update'})
        yield* Fiber.join(changed)
        const edited = yield* part()
        expect(edited?.code).toContain('Show the version')
        expect(edited?.revision).not.toBe(first?.revision)

        writeFileSync(entry, `import {Plugin} from '@conciv/frontend-plugin-api'\n\nexport default <p>broken</p\n`)
        const failure = yield* Effect.flip(part())
        expect(failure.message).toContain(`The ./plugin-experimental source ${entry} did not build`)
        expect(failure.message).toContain('(4:')

        writeFileSync(path.join(folder, 'plugin-experimental.cjs'), 'exports.default = {setup() {}}\n')
        expect((yield* part())?.code).toBe('exports.default = {setup() {}}\n')
      }).pipe(Effect.scoped, Effect.provide(services)),
    )
  })
})
