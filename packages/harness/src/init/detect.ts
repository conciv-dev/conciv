import {Effect, FileSystem} from 'effect'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {delimiter, join} from 'node:path'
import {INIT_HARNESS_IDS, type InitHarnessId} from '@conciv/types/harness-types'
import {initContributions} from './registry.js'

export type FoundHarness = {id: InitHarnessId; via: 'path' | 'config'}

const detectHarness = Effect.fn('core.hub.detectHarness')(function* (
  id: InitHarnessId,
  pathDirs: string[],
  home: string,
): Effect.fn.Return<FoundHarness[], never, FileSystem.FileSystem> {
  const fs = yield* FileSystem.FileSystem
  const {bin, configDir} = initContributions[id].detection
  const onPath = yield* Effect.forEach(
    pathDirs,
    (dir) =>
      fs
        .stat(join(dir, bin))
        .pipe(Effect.match({onFailure: () => false, onSuccess: (info) => (info.mode & 0o111) !== 0})),
    {concurrency: 'unbounded'},
  )
  if (onPath.includes(true)) return [{id, via: 'path'}]
  if (yield* Effect.isSuccess(fs.access(join(home, ...configDir)))) return [{id, via: 'config'}]
  return []
})

export const discoverHarnesses = Effect.fn('core.hub.detectHarnesses')(function* (env: {PATH: string; HOME: string}) {
  const pathDirs = env.PATH.split(delimiter).filter((entry) => entry.length > 0)
  const found = yield* Effect.forEach(INIT_HARNESS_IDS, (id) => detectHarness(id, pathDirs, env.HOME), {
    concurrency: 'unbounded',
  })
  return found.flat()
}, Effect.provide(NodeFileSystem.layer))

export function detectHarnesses(env: {PATH: string; HOME: string}) {
  return Effect.runPromise(discoverHarnesses(env))
}
