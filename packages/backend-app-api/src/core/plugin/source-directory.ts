import path from 'path'
import {Effect, Option} from 'effect'
import {Log} from '@internal/log/effect'
import {FSUtil} from '../../util/fs-util.js'

export const names = ['plugin', 'plugins'] as const

export const discover = Effect.fn('PluginSourceDirectory.discover')(function* (
  fs: FSUtil.Interface,
  directory: string,
) {
  const children = (yield* Effect.forEach(names, (source) =>
    fs.readDirectoryEntries(path.join(directory, source)).pipe(
      Effect.catchIf(
        (error) => error.reason._tag === 'NotFound',
        () => Effect.succeed([]),
      ),
      Effect.catch((cause) =>
        Log.error('Plugin directory discovery failed', {directory, source, cause}).pipe(Effect.as([])),
      ),
      Effect.map((entries) => entries.map((entry) => ({...entry, target: path.join(directory, source, entry.name)}))),
    ),
  ))
    .flat()
    .toSorted((a, b) => (a.target < b.target ? -1 : a.target > b.target ? 1 : 0))
  const targets = yield* Effect.forEach(children, (entry) =>
    Effect.gen(function* () {
      const source = entry.target.endsWith('.ts') || entry.target.endsWith('.js')
      if (entry.type === 'File' && source) return Option.some(entry.target)
      if (entry.type === 'Directory') return Option.some(entry.target)
      if (entry.type !== 'SymbolicLink') return Option.none<string>()
      if (source && (yield* fs.isFile(entry.target))) return Option.some(entry.target)
      if (yield* fs.isDir(entry.target)) return Option.some(entry.target)
      return Option.none<string>()
    }).pipe(
      Effect.catch((cause) =>
        Log.warn('Could not inspect the plugin link, forwarding it to the loader', {
          target: entry.target,
          code: cause.code,
        }).pipe(Effect.as(Option.some(entry.target))),
      ),
    ),
  )
  return targets.flatMap(Option.toArray)
})
