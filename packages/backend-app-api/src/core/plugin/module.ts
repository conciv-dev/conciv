import type {Plugin, Services} from '@conciv/backend-plugin-api/effect/plugin'
import * as Host from '@conciv/backend-plugin-api/host'
import type {buildExperimental} from '@conciv/frontend-plugin-api/vite'
import {ExperimentalBundle, type Source} from '@conciv/protocol/schema/plugin'
import {createPluginSources} from '../../plugin/source.js'
import {Hash} from '../../util/hash.js'
import {causeFrom, pluginHostErrors} from '@conciv/errors'
import * as Npm from '../../util/npm.js'
import {Deferred, Duration, Effect, FiberSet, PubSub, RcMap, Schema, Stream} from 'effect'
import path from 'path'
import {readFile, realpath, stat} from 'node:fs/promises'
import {stripVTControlCharacters} from 'node:util'
import {z} from 'zod'
import {fileURLToPath, pathToFileURL} from 'url'
import type * as ConfigPluginSource from '../config/plugin/source.js'
import type {Chunks, Generation} from './service.js'
import * as PluginPromise from './promise.js'
import * as ManagedPolicy from '../managed-policy.js'
import * as Watcher from '../filesystem/watcher.js'

export const make = Effect.fn('PluginModule.make')(function* () {
  const policies = yield* ManagedPolicy.ConfiguredPolicies
  const watcher = yield* Watcher.Service
  const runPromise = yield* FiberSet.makeRuntimePromise()
  const changes = yield* PubSub.unbounded<void>()
  const watches = yield* RcMap.make({
    lookup: Effect.fn('PluginModule.watch')(function* (file: string) {
      const ready = yield* Deferred.make<void>()
      const target = yield* Effect.promise(() => watchTarget(file))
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
  const sources = yield* Effect.acquireRelease(
    Effect.sync(() => createPluginSources(runPromise, watch)),
    (created) => Effect.sync(() => created.dispose()),
  )
  return {
    load: (operation: Extract<ConfigPluginSource.Operation, {type: 'add'}>, options?: {readonly install?: boolean}) =>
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

export function source(target: string, version?: string): Source {
  if (path.isAbsolute(target)) return {type: 'local', path: target}
  return {type: 'package', target, ...(version ? {version} : {})}
}

function watchTarget(file: string): Promise<Watcher.WatchInput> {
  return stat(file).then(
    (info) => ({path: file, type: info.isDirectory() ? 'directory' : 'file'}),
    (cause) => {
      if (path.dirname(file) === file) throw cause
      return watchTarget(path.dirname(file))
    },
  )
}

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

const load = Effect.fn('PluginModule.load')(function* (
  operation: Extract<ConfigPluginSource.Operation, {type: 'add'}>,
  sources: ReturnType<typeof createPluginSources>,
  watch: (file: string) => Effect.Effect<void>,
  options?: {readonly install?: boolean},
) {
  const local = path.isAbsolute(operation.target)
  const npm = yield* Npm.Service
  const installed = local
    ? undefined
    : options?.install === false
      ? yield* npm.resolve(operation.target)
      : yield* npm.add(operation.target)
  const entrypoints: Host.Entrypoints =
    local && (yield* Effect.promise(() => stat(operation.target))).isFile()
      ? {server: pathToFileURL(operation.target).href}
      : yield* Effect.promise(() => Host.resolve(installed ?? {directory: operation.target}))
  const entrypoint = entrypoints.server
  const found = entrypoint || entrypoints.experimental
  if (!local && options?.install === false && !found) return {pending: true as const}
  if (!found) return yield* Effect.fail(pluginHostErrors.ENTRYPOINT_NOT_FOUND({target: operation.target}))
  yield* Effect.log({msg: 'loading plugin', id: operation.target, entrypoint: found})
  const server = entrypoint
    ? yield* loadServer(entrypoint, local ? sources : undefined, installed?.revision)
    : undefined
  const plugin = server?.plugin ?? {
    id: yield* Effect.promise(() => Host.packageId(installed ?? {directory: operation.target})),
    effect: () => Effect.void,
  }
  const revision = JSON.stringify([operation, server ? server.version : installed?.revision])
  const experimental = entrypoints.experimental
    ? yield* loadExperimental(entrypoints.experimental, local ? watch : undefined, revision, operation.options)
    : undefined
  return {
    id: plugin.id,
    features: {
      ...(entrypoint ? {server: true as const} : {}),
      ...(entrypoint && entrypoints.rpc ? {rpc: true as const} : {}),
      ...(entrypoints.experimental ? {experimental: true as const} : {}),
    },
    experimental,
    revision,
    source: source(operation.target, installed?.version),
    effect: (host) => plugin.effect({...host, options: operation.options}),
  } satisfies Generation
})

const loadExperimental = Effect.fn('PluginModule.loadExperimental')(function* (
  file: string,
  watch: ((file: string) => Effect.Effect<void>) | undefined,
  revision: string,
  options: unknown,
) {
  const entry = fileURLToPath(file)
  if (watch) yield* watch(entry)
  const bundle = /\.tsx?$/.test(entry) ? yield* buildSource(entry, watch) : yield* readBuilt(entry)
  return {
    file: bundle.file,
    code: bundle.code,
    revision: Hash.sha256(JSON.stringify([revision, watch ? Hash.sha256(bundle.code) : undefined])),
    options: yield* Schema.decodeUnknownEffect(ExperimentalOptions)(options).pipe(
      Effect.mapError((cause) => pluginHostErrors.EXPERIMENTAL_OPTIONS_NOT_JSON({cause})),
    ),
    chunks: bundle.chunks,
  }
})

const readBuilt = Effect.fn('PluginModule.readBuilt')(function* (entry: string) {
  return {
    file: pathToFileURL(entry).href,
    code: yield* Effect.tryPromise({
      try: () => readFile(entry, 'utf8'),
      catch: (cause) => pluginHostErrors.EXPERIMENTAL_UNREADABLE({entry, ...causeFrom(cause)}),
    }),
    chunks: yield* readChunks(entry),
  }
})

const Builder = Schema.Struct({
  buildExperimental: Schema.declare<typeof buildExperimental>(
    (input): input is typeof buildExperimental => typeof input === 'function',
  ),
})

const buildSource = Effect.fn('PluginModule.buildSource')(function* (
  entry: string,
  watch: ((file: string) => Effect.Effect<void>) | undefined,
) {
  const folder = path.dirname(entry)
  if (watch) yield* watch(folder)
  const read: string[] = []
  const watchRead = watch
    ? Effect.promise(() => realpath(folder)).pipe(
        Effect.flatMap((real) =>
          Effect.forEach(
            read.filter((file) => !file.startsWith(real + path.sep) && !file.split(path.sep).includes('node_modules')),
            watch,
            {discard: true},
          ),
        ),
      )
    : Effect.void
  const built = yield* Effect.tryPromise({
    try: async () => {
      const builder = Schema.decodeUnknownSync(Builder)(await Host.load('@conciv/frontend-plugin-api/vite', folder))
      return builder.buildExperimental(entry, (file) => read.push(file))
    },
    catch: (cause) =>
      pluginHostErrors.EXPERIMENTAL_BUILD_FAILED({
        entry,
        reason: stripVTControlCharacters(cause instanceof Error ? cause.message : String(cause)),
        ...causeFrom(cause),
      }),
  }).pipe(Effect.ensuring(watchRead))
  return {
    file: pathToFileURL(path.join(folder, 'plugin-experimental.cjs')).href,
    code: built.code,
    chunks: {
      start: built.start,
      files: new Map(
        built.chunks.map((chunk) => [
          chunk.file,
          {sha256: Hash.sha256(chunk.code), imports: chunk.imports, code: chunk.code},
        ]),
      ),
    } satisfies Chunks,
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
  const text = yield* Effect.tryPromise({
    try: () =>
      readFile(manifest, 'utf8').catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return undefined
        throw error
      }),
    catch: (cause) => refusal("can't be read", cause),
  })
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
        sha256: Effect.tryPromise({
          try: () => readFile(path.join(path.dirname(manifest), record.file)),
          catch: (cause) => refusal(`lists ${record.file}, which can't be read`, cause),
        }).pipe(Effect.map(Hash.sha256)),
        imports: imported(record.imports),
      }).pipe(Effect.map((chunk) => [record.file, chunk] as const)),
    {concurrency: 8},
  )
  return {start: start.flat(), files: new Map(files)} satisfies Chunks
})

const loadServer = Effect.fn('PluginModule.loadServer')(function* (
  entrypoint: string,
  sources: ReturnType<typeof createPluginSources> | undefined,
  revision: string | undefined,
) {
  const loaded = yield* Effect.promise(() =>
    sources ? sources.read(entrypoint) : Host.load(entrypoint).then((module) => ({module, version: revision})),
  )
  const value = (yield* Schema.decodeUnknownEffect(Module)(loaded.module).pipe(
    Effect.mapError((cause) => pluginHostErrors.DEFINITION_INVALID({cause})),
  )).default
  return {plugin: 'effect' in value ? value : PluginPromise.fromPromise(value), version: loaded.version}
})
