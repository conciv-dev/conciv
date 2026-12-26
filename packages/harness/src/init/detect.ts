import {Effect, FileSystem} from 'effect'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {causeFrom, harnessErrors} from '@conciv/errors'
import type {EvlogError} from 'evlog'
import {whenMissing} from '../_shared/when-missing.js'
import {delimiter, join} from 'node:path'
import {INIT_HARNESS_IDS, type InitHarnessId} from '@conciv/types/harness-types'
import {initContributions} from './registry.js'

export type FoundHarness = {id: InitHarnessId; via: 'path' | 'config'}

const detectHarness = Effect.fn('core.hub.detectHarness')(function* (
  id: InitHarnessId,
  pathDirs: string[],
  home: string,
): Effect.fn.Return<FoundHarness[], EvlogError, FileSystem.FileSystem> {
  const fs = yield* FileSystem.FileSystem
  const {bin, configDir} = initContributions[id].detection
  const onPath = yield* Effect.forEach(
    pathDirs,
    (dir) =>
      fs.stat(join(dir, bin)).pipe(
        Effect.map((info) => (info.mode & 0o111) !== 0),
        Effect.catch(whenMissing(false)),
        Effect.result,
      ),
    {concurrency: 'unbounded'},
  )
  if (onPath.some((entry) => entry._tag === 'Success' && entry.success)) return [{id, via: 'path'}]
  const path = join(home, ...configDir)
  if (
    yield* fs
      .exists(path)
      .pipe(Effect.mapError((cause) => harnessErrors.CONFIG_READ_FAILED({path, ...causeFrom(cause)})))
  )
    return [{id, via: 'config'}]
  const failed = onPath.find((entry) => entry._tag === 'Failure')
  if (failed) return yield* Effect.fail(harnessErrors.CLI_ACCESS_FAILED({bin, ...causeFrom(failed.failure)}))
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
