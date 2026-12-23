import {once} from 'node:events'
import {createServer} from 'node:http'
import {test as base, vi, type TestAPI} from 'vitest'
import {createTtySessions, type TtySessions} from '../../src/engine/pty/pty-sessions.js'
import {Context, Effect, Exit, Layer, Scope} from 'effect'
import * as Watcher from '@conciv/backend-app-api/core/filesystem/watcher'
import * as NodePath from '@effect/platform-node/NodePath'
import * as Settings from '../../src/engine/settings/settings-storage.js'
import {makeMaker} from '@conciv/protocol/schema/identifier'
import {linesContext, unitsRuntime, type UnitsRuntime} from './runtime.js'

type SettingsParts = {
  readonly settings: Settings.Interface
  readonly emit: (update: Watcher.Update) => Promise<void>
  readonly close: () => Promise<void>
}

type EnginePartFixtures = {
  unitsRuntime: UnitsRuntime
  fakeTimers: (config: Parameters<typeof vi.useFakeTimers>[0]) => void
  ttySessions: (options: Omit<Parameters<typeof createTtySessions>[0], 'ids'>) => TtySessions
  settingsStorage: (locations: Settings.SettingsLocations) => Promise<SettingsParts>
  otlpEndpoint: string
}

export const test: TestAPI<EnginePartFixtures> = base.extend<EnginePartFixtures>({
  unitsRuntime: async ({task: _task}, use) => {
    const units = unitsRuntime()
    await use(units)
    await units.dispose()
  },
  fakeTimers: async ({task: _task}, use) => {
    await use((config) => {
      vi.useFakeTimers(config)
    })
    vi.useRealTimers()
  },
  ttySessions: async ({task: _task}, use) => {
    const opened: TtySessions[] = []
    const ids = makeMaker()
    await use((options) => {
      const sessions = createTtySessions({...options, ids})
      opened.push(sessions)
      return sessions
    })
    for (const sessions of opened) sessions.shutdown()
  },
  settingsStorage: async ({task: _task}, use) => {
    const opened: Scope.Closeable[] = []
    const lines = linesContext()
    const ids = makeMaker()
    await use(async (locations) => {
      const lifetime = Scope.makeUnsafe()
      opened.push(lifetime)
      const context = await Effect.runPromise(
        Layer.build(
          Settings.layer(locations, ids).pipe(
            Layer.provideMerge(Watcher.testLayer),
            Layer.provide(Layer.mergeAll(NodePath.layer, Layer.succeedContext(lines))),
          ),
        ).pipe(Scope.provide(lifetime), Effect.orDie),
      )
      const watcher = Context.get(context, Watcher.Test)
      return {
        settings: Context.get(context, Settings.Service),
        emit: (update) => Effect.runPromise(watcher.emit(update)),
        close: () => Effect.runPromise(Scope.close(lifetime, Exit.void)),
      }
    })
    for (const lifetime of opened) await Effect.runPromise(Scope.close(lifetime, Exit.void))
  },
  otlpEndpoint: async ({task: _task}, use) => {
    const server = createServer((_request, response) => {
      response.writeHead(200, {'content-type': 'application/json'}).end('{}')
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    await use(`http://127.0.0.1:${typeof address === 'object' && address !== null ? address.port : 0}`)
    await new Promise<void>((resolve) => server.close(() => resolve()))
  },
})
