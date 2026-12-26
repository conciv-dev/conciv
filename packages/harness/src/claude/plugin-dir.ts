import {Effect, FileSystem} from 'effect'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {causeFrom, harnessErrors} from '@conciv/errors'
import {dirname, join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const MAX_LEVELS = 6

function candidateDirs(): string[] {
  const start = dirname(fileURLToPath(import.meta.url))
  return Array.from({length: MAX_LEVELS}, (_, level) => resolve(start, ...Array<string>(level).fill('..')))
}

export const claudePluginDir = Effect.fn('core.harness.claudePluginDir')(function* () {
  const fs = yield* FileSystem.FileSystem
  const candidates = candidateDirs().map((dir) => join(dir, 'plugins', 'claude'))
  const found = yield* Effect.forEach(
    candidates,
    (candidate) => {
      const path = join(candidate, '.claude-plugin', 'plugin.json')
      return fs
        .exists(path)
        .pipe(Effect.mapError((cause) => harnessErrors.CONFIG_READ_FAILED({path, ...causeFrom(cause)})))
    },
    {concurrency: 'unbounded'},
  )
  return candidates[found.indexOf(true)] ?? null
}, Effect.provide(NodeFileSystem.layer))
