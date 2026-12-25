import type {EvlogError} from 'evlog'
import type {Plugin, Services} from '@conciv/backend-plugin-api/effect/plugin'
import * as Host from '@conciv/backend-plugin-api/host'
import {ExperimentalBundle, type Features, type Source} from '@conciv/protocol/schema/plugin'
import {createPluginSources, loadModule} from '../../plugin/source.js'
import {Hash} from '../../util/hash.js'
import {causeFrom, pluginHostErrors} from '@conciv/errors'
import * as Npm from '../../util/npm.js'
import {Deferred, Duration, Effect, FileSystem, FiberSet, Result, PubSub, RcMap, Schedule, Schema, Stream} from 'effect'
import path from 'path'
import {z} from 'zod'
import {fileURLToPath, pathToFileURL} from 'url'
import type * as ConfigPluginSource from '../config/plugin/source.js'
import type {Chunks, Generation} from './service.js'
import * as PluginPromise from './promise.js'
import * as ManagedPolicy from '../managed-policy.js'
import * as Watcher from '../filesystem/watcher.js'
import {Log} from '@internal/log'

export const make = Effect.fn('PluginModule.make')(function* () {
  const fs = yield* FileSystem.FileSystem
  const policies = yield* ManagedPolicy.ConfiguredPolicies
  const watcher = yield* Watcher.Service
  const run = yield* FiberSet.makeRuntime<FileSystem.FileSystem>()
  const changes = yield* Effect.acquireRelease(PubSub.unbounded<void>(), PubSub.shutdown)
  const watches = yield* RcMap.make({
    lookup: Effect.fn('PluginModule.watch')(function* (file: string) {
      const ready = yield* Deferred.make<void>()
      const target = yield* watchTarget(fs, file)
      const updates = yield* watcher.subscribe(target, Deferred.succeed(ready, undefined))
      yield* updates.pipe(
        Stream.runForEach(() => PubSub.publish(changes, undefined)),
        Effect.ensuring(Deferred.succeed(ready, undefined)),
        Effect.forkScoped({startImmediately: true}),
      )
      yield* Deferred.await(ready)
    }),
    idleTimeToLive: Duration.infinity,
  })
  const watch = (file: string) => Effect.scoped(RcMap.get(watches, file))
  const sources = createPluginSources({run, scope: yield* Effect.scope}, watch)
  return {
    load: (operation: Extract<ConfigPluginSource.Operation, {type: 'add'}>, options?: LoadOptions) =>
      Effect.gen(function* () {
        const version = operation.target.lastIndexOf('@')
        const target =
          path.isAbsolute(operation.target) || version <= 0 ? operation.target : operation.target.slice(0, version)
        if (ManagedPolicy.decision(ManagedPolicy.statements(policies), 'plugin.use', target) === 'deny')
          return {blocked: true as const}
        return yield* load(operation, sources, watch, options)
      }),
    changes: () => Stream.fromPubSub(changes),
  }
})

type LoadOptions = {readonly install?: boolean; readonly running?: Features}

export function source(target: string, version?: string): Source {
  if (path.isAbsolute(target)) return {type: 'local', path: target}
  return {type: 'package', target, ...(version ? {version} : {})}
}

const watchTarget = Effect.fn('PluginModule.watchTarget')(function* (fs: FileSystem.FileSystem, file: string) {
  let target = file
  while (true) {
    const info = yield* Effect.result(fs.stat(target))
    if (Result.isSuccess(info)) {
      const input: Watcher.WatchInput = {path: target, type: info.success.type === 'Directory' ? 'directory' : 'file'}
      return input
    }
    const parent = path.dirname(target)
    if (parent === target)
      return yield* Effect.fail(
        pluginHostErrors.TARGET_READ_FAILED({target, ...causeFrom(info.failure.reason.cause ?? info.failure)}),
      )
    target = parent
  }
})

const ExperimentalOptions = ExperimentalBundle.fields.options

const Module = Schema.Struct({
  default: Schema.Union([
    Schema.Struct({
      id: Schema.String,
      effect: Schema.declare<Plugin<Services, Error>['effect']>(
        (input): input is Plugin<Services, Error>['effect'] => typeof input === 'function',
      ),
    }),
    Schema.Struct({
      id: Schema.String,
      setup: Schema.declare<Parameters<typeof PluginPromise.fromPromise>[0]['setup']>(
        (input): input is Parameters<typeof PluginPromise.fromPromise>[0]['setup'] => typeof input === 'function',
      ),
    }),
  ]),
})

const RebuildCode = z.object({code: z.enum(['ENOENT', 'ENOTDIR'])})

const midRebuild = (cause: unknown) => RebuildCode.safeParse(cause).success

const MissingModule = z.object({code: z.literal('ERR_MODULE_NOT_FOUND'), url: z.string()})

const sameFile = (url: string, entrypoint: string) => new URL(url).pathname === new URL(entrypoint).pathname

const importFailure = (target: string, entrypoint: string, cause: unknown) => {
  if (midRebuild(cause)) return pluginHostErrors.TARGET_UNREADABLE({target, ...causeFrom(cause)})
  const missing = MissingModule.safeParse(cause)
  if (!missing.success) return pluginHostErrors.ENTRYPOINT_UNLOADABLE({entry: entrypoint, ...causeFrom(cause)})
  return sameFile(missing.data.url, entrypoint)
    ? pluginHostErrors.TARGET_UNREADABLE({target, ...causeFrom(cause)})
    : pluginHostErrors.MODULE_FILE_MISSING({resolved: missing.data.url, ...causeFrom(cause)})
}

const rebuildAttempts = 20

const rebuildDelay = Duration.millis(25)

const rebuildable = [pluginHostErrors.TARGET_UNREADABLE, pluginHostErrors.ENTRYPOINT_NOT_FOUND]

const diskFailure = (target: string, cause: unknown) =>
  midRebuild(cause)
    ? pluginHostErrors.TARGET_UNREADABLE({target, ...causeFrom(cause)})
    : pluginHostErrors.TARGET_READ_FAILED({target, ...causeFrom(cause)})

const whileRebuilding = <A, E, R>(operation: Effect.Effect<A, E, R>) =>
  operation.pipe(
    Effect.retry({
      while: (failure: E) => rebuildable.some((error) => error.is(failure)),
      times: rebuildAttempts,
      schedule: Schedule.spaced(rebuildDelay),
    }),
  )

const load = Effect.fn('PluginModule.load')(function* (
  operation: Extract<ConfigPluginSource.Operation, {type: 'add'}>,
  sources: ReturnType<typeof createPluginSources>,
  watch: (file: string) => Effect.Effect<void, EvlogError>,
  options?: LoadOptions,
) {
  const local = path.isAbsolute(operation.target)
  const npm = yield* Npm.Service
  const installed = local
    ? undefined
    : options?.install === false
      ? yield* npm.resolve(operation.target)
      : yield* npm.add(operation.target)
  const target = installed ?? {directory: operation.target}
  const fs = yield* FileSystem.FileSystem
  const discover = Effect.gen(function* () {
    const entrypoints: Host.Entrypoints =
      local &&
      (yield* fs
        .stat(operation.target)
        .pipe(Effect.mapError((error) => diskFailure(operation.target, error.reason.cause ?? error)))).type === 'File'
        ? {server: pathToFileURL(operation.target).href}
        : yield* Host.resolveEntries(target).pipe(
            Effect.mapError((error) => diskFailure(operation.target, error.cause ?? error)),
          )
    const entrypoint = entrypoints.server
    const found = entrypoint || entrypoints.experimental
    if (!found && !local && options?.install === false) return {pending: true as const}
    if (!found) return yield* Effect.fail(pluginHostErrors.ENTRYPOINT_NOT_FOUND({target: operation.target}))
    if (!entrypoint && options?.running?.server)
      return yield* Effect.fail(pluginHostErrors.TARGET_UNREADABLE({target: operation.target}))
    yield* Log.info('loading plugin', {id: operation.target, entrypoint: found})
    const server = entrypoint
      ? yield* loadServer(operation.target, entrypoint, local ? sources : undefined, installed?.revision)
      : undefined
    const plugin = server?.plugin ?? {
      id: yield* Host.packageId(target).pipe(
        Effect.mapError((error) => diskFailure(operation.target, error.cause ?? error)),
      ),
      effect: () => Effect.void,
    }
    return {entrypoints, server, plugin}
  })
  const loaded = yield* local && options?.running !== undefined ? whileRebuilding(discover) : discover
  if ('pending' in loaded) return {pending: true as const}
  const entrypoint = loaded.entrypoints.server
  const revision = JSON.stringify([operation, loaded.server ? loaded.server.version : installed?.revision])
  const experimental = loaded.entrypoints.experimental
    ? yield* loadExperimental(loaded.entrypoints.experimental, local ? watch : undefined, revision, operation.options)
    : undefined
  return {
    id: loaded.plugin.id,
    features: {
      ...(entrypoint ? {server: true as const} : {}),
      ...(entrypoint && loaded.entrypoints.rpc ? {rpc: true as const} : {}),
      ...(loaded.entrypoints.experimental ? {experimental: true as const} : {}),
    },
    experimental,
    revision,
    source: source(operation.target, installed?.version),
    effect: (host) => loaded.plugin.effect({...host, options: operation.options}),
  } satisfies Generation
})

const loadExperimental = Effect.fn('PluginModule.loadExperimental')(function* (
  file: string,
  watch: ((file: string) => Effect.Effect<void, EvlogError>) | undefined,
  revision: string,
  options: unknown,
) {
  const entry = fileURLToPath(file)
  if (watch) yield* watch(entry)
  const fs = yield* FileSystem.FileSystem
  const code = yield* fs
    .readFileString(entry)
    .pipe(
      Effect.mapError((error) =>
        pluginHostErrors.EXPERIMENTAL_UNREADABLE({entry, ...causeFrom(error.reason.cause ?? error)}),
      ),
    )
  return {
    file,
    code,
    revision: Hash.sha256(JSON.stringify([revision, watch ? Hash.sha256(code) : undefined])),
    options: yield* Schema.decodeUnknownEffect(ExperimentalOptions)(options).pipe(
      Effect.mapError((cause) => pluginHostErrors.EXPERIMENTAL_OPTIONS_NOT_JSON({cause})),
    ),
    chunks: yield* readChunks(entry),
  }
})

const ChunkFile = z.string().regex(/^[\w.-]+\.cjs$/)

const ChunkImports = z.array(z.string()).optional()

const Manifest = z.record(
  z.string(),
  z.union([
    z.object({file: z.string(), isEntry: z.literal(true), imports: ChunkImports}),
    z.object({file: ChunkFile, isEntry: z.literal(false).optional(), imports: ChunkImports}),
  ]),
)

const readChunks = Effect.fn('PluginModule.readChunks')(function* (entry: string) {
  const manifest = `${entry}.manifest.json`
  const refusal = (problem: string, cause?: unknown) =>
    pluginHostErrors.CHUNK_MANIFEST_INVALID({entry, problem, ...causeFrom(cause)})
  const fs = yield* FileSystem.FileSystem
  const text = yield* fs.readFileString(manifest).pipe(
    Effect.catchIf(
      (error) => error.reason._tag === 'NotFound',
      () => Effect.undefined,
    ),
    Effect.mapError((error) => refusal("can't be read", error.reason.cause ?? error)),
  )
  if (text === undefined) return {start: [], files: new Map()} satisfies Chunks
  const records = new Map(
    Object.entries(
      yield* Effect.try({
        try: () => Manifest.parse(JSON.parse(text)),
        catch: (cause) => refusal('is malformed', cause),
      }),
    ),
  )
  const chunkKey = (key: string) => !records.get(key)?.isEntry
  const imported = (keys: readonly string[] = []) =>
    Effect.forEach(keys.filter(chunkKey), (key) => {
      const file = records.get(key)?.file
      if (file === undefined) return Effect.fail(refusal(`imports ${key}, which it does not list`))
      if (!ChunkFile.safeParse(file).success)
        return Effect.fail(refusal(`imports ${key}, whose file ${file} is not a chunk`))
      return Effect.succeed(file)
    })
  const listed = [...records.values()]
  const start = yield* Effect.forEach(
    listed.filter((record) => record.isEntry),
    (record) => imported(record.imports),
  )
  const files = yield* Effect.forEach(
    listed.filter((record) => !record.isEntry),
    (record) =>
      Effect.all({
        sha256: fs.readFile(path.join(path.dirname(manifest), record.file)).pipe(
          Effect.mapError((error) => refusal(`lists ${record.file}, which can't be read`, error.reason.cause ?? error)),
          Effect.map((bytes) => Hash.sha256(Buffer.from(bytes))),
        ),
        imports: imported(record.imports),
      }).pipe(Effect.map((chunk) => [record.file, chunk] as const)),
    {concurrency: 8},
  )
  return {start: start.flat(), files: new Map(files)} satisfies Chunks
})

const loadServer = Effect.fn('PluginModule.loadServer')(function* (
  target: string,
  entrypoint: string,
  sources: ReturnType<typeof createPluginSources> | undefined,
  revision: string | undefined,
) {
  const failed = (cause: unknown) => importFailure(target, entrypoint, cause)
  const loaded = sources
    ? yield* sources.read(entrypoint, failed)
    : {module: yield* loadModule(entrypoint, failed), version: revision}
  const value = (yield* Schema.decodeUnknownEffect(Module)(loaded.module).pipe(
    Effect.mapError((cause) => pluginHostErrors.DEFINITION_INVALID({cause})),
  )).default
  return {plugin: 'effect' in value ? value : PluginPromise.fromPromise(value), version: loaded.version}
})
