import {Hash} from '../util/hash.js'
import type {EvlogError} from 'evlog'
import {fileURLToPath} from 'node:url'
import {Log} from '@internal/log/effect'
import {causeFrom, engineErrors} from '@conciv/errors'
import {Effect, Fiber, FileSystem, Scope} from 'effect'
import * as Host from '@conciv/backend-plugin-api/host'

type Run = <A, E>(effect: Effect.Effect<A, E, FileSystem.FileSystem>) => Fiber.Fiber<A, E>
type Source = {
  loaded: Fiber.Fiber<{version: string; module: unknown}, EvlogError>
  files: Map<string, {digest: Fiber.Fiber<string, EvlogError>; directory: boolean}>
}

export function loadModule(specifier: string, failed: (cause: unknown) => EvlogError) {
  return Host.load(specifier, failed)
}

export function createPluginSources(
  owner: {run: Run; scope: Scope.Scope},
  watch: (file: string) => Effect.Effect<void, EvlogError>,
) {
  const sources = new Map<string, Source>()
  const {run, scope} = owner
  const watching = new Set<Fiber.Fiber<void, EvlogError>>()
  const waitForWatches = () => Effect.forEach([...watching], Fiber.join, {concurrency: 'unbounded', discard: true})
  return {
    read: Effect.fn('PluginModule.readSource')(function* (entrypoint: string, failed: (cause: unknown) => EvlogError) {
      yield* waitForWatches()
      const previous = sources.get(entrypoint)
      if (previous) {
        const same = yield* unchanged(previous.files).pipe(
          Effect.tapError(() =>
            Effect.sync(() => {
              if (sources.get(entrypoint) === previous) sources.delete(entrypoint)
            }),
          ),
        )
        if (same) return yield* Fiber.join(previous.loaded)
      }
      const files: Source['files'] = new Map()
      const track = (file: string, directory = false) => {
        if (files.has(file)) return
        files.set(file, {digest: run(digest(file, directory)), directory})
        const pending = run(watch(file))
        watching.add(pending)
        pending.addObserver(() => watching.delete(pending))
      }
      track(fileURLToPath(entrypoint))
      const {prepareSource} = yield* Effect.tryPromise({try: () => import('./source.node.js'), catch: failed})
      const prepared = yield* Effect.acquireRelease(
        Effect.try({try: () => prepareSource(entrypoint, track), catch: failed}),
        (hook) => Effect.sync(() => hook.dispose()),
      ).pipe(Scope.provide(scope))
      const loaded = run(
        loadModule(prepared.version, failed).pipe(
          Effect.tap(() => Effect.forEach([...files.values()], ({digest}) => Fiber.join(digest), {discard: true})),
          Effect.map((module) => ({version: prepared.version, module})),
        ),
      )
      sources.set(entrypoint, {loaded, files})
      loaded.addObserver((exit) => {
        if (exit._tag === 'Failure' && sources.get(entrypoint)?.loaded === loaded) sources.delete(entrypoint)
      })
      const result = yield* Fiber.await(loaded)
      yield* waitForWatches()
      return yield* result
    }),
  }
}

const unchanged = Effect.fn('PluginModule.unchanged')(function* (files: Source['files']) {
  const same = yield* Effect.forEach(
    [...files],
    ([file, item]) =>
      Effect.gen(function* () {
        const old = yield* Fiber.join(item.digest)
        const current = yield* digest(file, item.directory)
        return old === current
      }),
    {concurrency: 'unbounded'},
  )
  return same.every(Boolean)
})

const digest = Effect.fn('PluginModule.digest')(function* (file: string, directory: boolean) {
  const fs = yield* FileSystem.FileSystem
  const read = directory
    ? fs.readDirectory(file).pipe(Effect.map((entries) => JSON.stringify(entries.toSorted())))
    : fs.readFile(file).pipe(Effect.map((bytes) => Buffer.from(bytes)))
  return yield* read.pipe(
    Effect.map(Hash.sha256),
    Effect.mapError((error) => engineErrors.PLUGIN_SOURCE_FAILED(causeFrom(error.reason.cause ?? error, {file}))),
    Effect.tapError((error) => Log.warn('Could not verify the plugin source digest', {file, code: error.code})),
  )
})
