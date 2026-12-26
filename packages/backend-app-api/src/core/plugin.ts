export {
  ChunkNotFound,
  Event,
  ExperimentalBundle,
  ExperimentalChunks,
  Id,
  Info,
  Source,
  State,
} from '@conciv/protocol/schema/plugin'

import path from 'node:path'
import {fileURLToPath} from 'node:url'
import * as Plugin from '@conciv/protocol/schema/plugin'
import * as NodeChildProcessSpawner from '@effect/platform-node/NodeChildProcessSpawner'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'
import {Hash} from '../util/hash.js'
import {catalogError, causeFrom, pluginHostErrors} from '@conciv/errors'
import {EvlogError} from 'evlog'
import type {BundlerCode} from '@conciv/backend-plugin-api/effect/plugin'
import {
  Cause,
  Clock,
  Context,
  Effect,
  Exit,
  FileSystem,
  Latch,
  Layer,
  Option,
  PubSub,
  Queue,
  Scope,
  Semaphore,
  Stream,
} from 'effect'
import * as Bus from './bus.js'
import * as PluginHost from './plugin/host.js'
import {
  type BundlerHook,
  type BundlerRegistration,
  type BundlerRegistry,
  type Chunks,
  type Failure,
  type Generation,
  type TransformedCode,
  Service,
} from './plugin/service.js'
import * as State from './state.js'
import {Log} from '@internal/log'
import {logContext, LogSettings} from '@internal/log/server'

export {awaitActivation, type Failure, type Generation, type Interface, Service} from './plugin/service.js'

export const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const scope = yield* Scope.make()
    const active = new Map<Plugin.Id, Slot>()
    const lock = Semaphore.makeUnsafe(1)
    const ready = yield* Latch.make(true)
    const pending = new Set<object>()
    let closed = false
    const holdUnsafe = () => {
      if (closed) return Effect.void
      const token = {}
      pending.add(token)
      ready.closeUnsafe()
      return Effect.sync(() => {
        if (pending.delete(token) && pending.size === 0) ready.openUnsafe()
      })
    }
    const hold = () => Effect.sync(holdUnsafe)
    const pendingFailures = yield* Effect.acquireRelease(Queue.unbounded<PendingFailure>(), Queue.shutdown)
    let discovered: readonly Failure[] = []
    let inventory: Plugin.Info[] = []
    const snapshot = () => [...Array.from(active.values()).map(slotInfo), ...discovered]
    const publish = State.changes(
      (items: readonly Plugin.Info[]) => [
        items,
        Array.from(active.values(), (entry) => entry.plugin.experimental?.revision),
      ],
      () => bus.publish(Plugin.Event.Updated, {}).pipe(Effect.asVoid),
    )
    const list = Effect.fn('Plugin.list')(function* () {
      return inventory
    })
    const bundlerChanges = yield* Effect.acquireRelease(PubSub.unbounded<void>(), (pubsub) => PubSub.shutdown(pubsub))
    const bundler = State.create<BundlerRegistration[], BundlerRegistry>({
      name: 'bundler',
      initial: () => [],
      notify: () => PubSub.publish(bundlerChanges, undefined).pipe(Effect.asVoid),
      editor: (registrations) => ({
        add: (hooks, plugin) => {
          registrations.push({plugin, hooks})
        },
      }),
    })
    const transform = Effect.fn('Plugin.transform')(function* (code: string, id: string) {
      yield* ready.await
      const chain = yield* Effect.reduce(
        bundler.get(),
        (): TransformChain => ({result: undefined, changes: 0}),
        (done: TransformChain, registration) => {
          const hook = registration.hooks.transform
          if (hook === undefined) return Effect.succeed(done)
          return runHook('transform', registration.plugin, id, () => hook(done.result?.code ?? code, id)).pipe(
            Effect.map((answer) => {
              const next = readCode(answer)
              return next === undefined ? done : {result: next, changes: done.changes + 1}
            }),
          )
        },
      )
      if (chain.result === undefined) return null
      return chain.changes === 1 ? chain.result : {code: chain.result.code}
    })
    const resolveId = Effect.fn('Plugin.resolveId')(function* (id: string, importer: string | undefined) {
      yield* ready.await
      return yield* firstAnswer(bundler.get(), (registration) => {
        const hook = registration.hooks.resolveId
        return hook === undefined
          ? Effect.succeed(null)
          : runHook('resolveId', registration.plugin, id, () => hook(id, importer))
      })
    })
    const loadModule = Effect.fn('Plugin.loadModule')(function* (id: string) {
      yield* ready.await
      return yield* firstAnswer(bundler.get(), (registration) => {
        const hook = registration.hooks.load
        return hook === undefined
          ? Effect.succeed(null)
          : runHook('load', registration.plugin, id, () => hook(id)).pipe(Effect.map(readCode))
      })
    })
    const experimental = Effect.fn('Plugin.experimental')(function* (id: Plugin.Id) {
      yield* Effect.annotateCurrentSpan({plugin: id})
      const part = active.get(id)?.plugin.experimental
      if (!part) return undefined
      return {
        file: path.basename(fileURLToPath(part.file)),
        code: part.code,
        revision: part.revision,
        options: part.options,
        chunks: yield* servedChunks(fileURLToPath(part.file), part.chunks, part.chunks.start),
      } satisfies Plugin.ExperimentalBundle
    })
    const experimentalChunk = Effect.fn('Plugin.experimentalChunk')(function* (id: Plugin.Id, file: string) {
      yield* Effect.annotateCurrentSpan({plugin: id, file})
      const part = active.get(id)?.plugin.experimental
      if (!part) return undefined
      if (!part.chunks.files.has(file)) return yield* Effect.fail(Plugin.ChunkNotFound.make({file}))
      return {
        revision: part.revision,
        chunks: yield* servedChunks(fileURLToPath(part.file), part.chunks, [file]),
      } satisfies Plugin.ExperimentalChunks
    })
    const hostContext = yield* Effect.context<Effect.Services<ReturnType<typeof PluginHost.make>>>()
    const logSettings = yield* LogSettings.Service
    const platform = yield* Layer.build(
      NodeChildProcessSpawner.layer.pipe(Layer.provideMerge(Layer.merge(NodeFileSystem.layer, NodePath.layer))),
    )
    const load = Effect.fnUntraced(function* (plugin: Generation) {
      const activation: Activation = {plugin, scope: yield* Scope.fork(scope)}
      const inherit = yield* State.inherit()
      const grouped = State.group((failure, refresh) => {
        activation.failure = {
          error: `Plugin disabled after ${failure.state}.transform failed. Check server logs for details.`,
          ref: `err_${crypto.randomUUID().slice(0, 8)}`,
        }
        Queue.offerUnsafe(pendingFailures, {
          plugin,
          scope: activation.scope,
          failure,
          refresh,
          ref: activation.failure.ref,
          release: holdUnsafe(),
        })
      })
      const exit = yield* PluginHost.make({list, bundler: bundler.transform}, plugin.id).pipe(
        Effect.provideContext(hostContext),
        Effect.flatMap((host) => plugin.effect(host)),
        grouped,
        inherit,
        Effect.updateContext((context: Context.Context<LogSettings.Interface>) =>
          Context.make(Scope.Scope, activation.scope).pipe(
            Context.merge(platform),
            Context.merge(logContext(context, plugin.id)),
            Context.add(Clock.Clock, Context.get(context, Clock.Clock)),
          ),
        ),
        Effect.provideService(LogSettings.Service, logSettings),
        Effect.withSpan('Plugin.load', {attributes: {'plugin.id': plugin.id}}),
        Effect.onExit((loaded) =>
          Exit.isFailure(loaded) && !activation.failure ? Scope.close(activation.scope, loaded) : Effect.void,
        ),
        Effect.exit,
      )
      if (activation.failure || Exit.isSuccess(exit)) return {activation} as const
      const detail = Cause.findErrorOption(exit.cause).pipe(
        Option.filter((failure) => failure instanceof Error),
        Option.map(describeLoadFailure),
        Option.getOrElse(() => Cause.pretty(exit.cause)),
      )
      yield* Log.error('Plugin activation failed', {'plugin.id': plugin.id, detail, cause: exit.cause})
      return {error: detail} as const
    })

    const activate = Effect.fn('Plugin.activate')(function* (
      plugins: readonly Generation[],
      failures: readonly Failure[] = [],
    ) {
      const definitions = plugins.map((plugin) => ({...plugin, id: Plugin.Id.make(plugin.id)}))
      const ids = new Set<Plugin.Id>()
      for (const definition of definitions) {
        if (ids.has(definition.id)) yield* Effect.die(pluginHostErrors.DUPLICATE_ID({id: definition.id}))
        ids.add(definition.id)
      }

      yield* Effect.acquireUseRelease(
        hold(),
        () =>
          lock.withPermit(
            Effect.gen(function* () {
              if (closed) return
              discovered = failures
              const current = Array.from(active.values())
              const changed = definitions.findIndex((definition, index) => {
                const entry = current[index]
                return entry?.plugin.id !== definition.id || entry.plugin.revision !== definition.revision
              })
              const prefix = changed === -1 ? definitions.length : changed
              for (const definition of definitions.slice(0, prefix)) {
                const entry = active.get(definition.id)
                if (entry) active.set(definition.id, {...entry, plugin: definition})
              }
              if (prefix === definitions.length && active.size === definitions.length) {
                inventory = snapshot()
                yield* publish(inventory)
                return
              }

              yield* State.batch(
                Effect.gen(function* () {
                  const previous = new Map(Array.from(active.entries()).slice(prefix))
                  yield* Effect.forEach(
                    Array.from(previous.entries()).toReversed(),
                    ([id, slot]) =>
                      Effect.gen(function* () {
                        active.delete(id)
                        if (!slot.activation || slot.activation.failure) return
                        yield* Scope.close(slot.activation.scope, Exit.void).pipe(
                          Effect.catchCause((cause) =>
                            Log.error('failed to clean up plugin', {'plugin.id': id, cause}),
                          ),
                        )
                      }),
                    {discard: true},
                  )
                  for (const definition of definitions.slice(prefix)) {
                    const slot = previous.get(definition.id)
                    if (slot?.activation?.failure && slot.plugin.revision === definition.revision) {
                      active.set(definition.id, {...slot, plugin: definition})
                      continue
                    }
                    const result = yield* load(definition)
                    if (result.activation !== undefined) {
                      active.set(definition.id, {
                        plugin: definition,
                        activation: result.activation,
                      })
                      continue
                    }
                    active.set(definition.id, {plugin: definition, error: result.error})

                    const fallback = slot?.activation
                    if (!fallback || fallback.failure) continue
                    const restored = yield* load(fallback.plugin)
                    if (restored.activation !== undefined) {
                      active.set(definition.id, {
                        plugin: definition,
                        activation: restored.activation,
                        error: result.error,
                      })
                      continue
                    }
                    yield* Log.error('failed to restore plugin; deactivating', {'plugin.id': definition.id})
                  }

                  inventory = snapshot()
                }),
              )
              yield* publish(inventory)
            }),
          ),
        (release) => release,
      )
    })

    yield* Queue.take(pendingFailures).pipe(
      Effect.flatMap((item) =>
        Effect.gen(function* () {
          yield* Log.error('Plugin disabled after transform failure', {
            'plugin.id': item.plugin.id,
            state: item.failure.state,
            ref: item.ref,
            cause: Cause.die(item.failure.cause),
          })
          yield* lock.withPermit(
            Effect.gen(function* () {
              if (closed) return
              inventory = snapshot()
              const refreshed = yield* State.batch(item.refresh).pipe(Effect.exit)
              yield* publish(inventory)
              if (Exit.isFailure(refreshed))
                yield* Log.error('Failed to refresh state after disabling plugin', {
                  'plugin.id': item.plugin.id,
                  ref: item.ref,
                  cause: refreshed.cause,
                })
            }),
          )
        }).pipe(
          Effect.ensuring(
            Scope.close(item.scope, Exit.void).pipe(
              Effect.catchCause((cause) =>
                Log.error('Failed to clean up disabled plugin', {'plugin.id': item.plugin.id, ref: item.ref, cause}),
              ),
              Effect.forkScoped({startImmediately: true}),
            ),
          ),
          Effect.catchCauseIf(
            (cause) => !Cause.hasInterrupts(cause),
            (cause) =>
              Log.error('failed to report disabled plugin', {'plugin.id': item.plugin.id, ref: item.ref, cause}),
          ),
          Effect.ensuring(item.release),
        ),
      ),
      Effect.forever,
      Effect.forkScoped,
    )

    const close = (exit: Exit.Exit<unknown, unknown>) =>
      lock.withPermit(
        Effect.gen(function* () {
          closed = true
          pending.clear()
          ready.openUnsafe()
          active.clear()
          yield* State.shutdown(Scope.close(scope, exit))
        }),
      )
    yield* Effect.addFinalizer(close)

    return Service.of({
      activate,
      close,
      awaitActivation: ready.await,
      hold,
      list,
      transform,
      resolveId,
      load: loadModule,
      bundlerChanges: Stream.fromPubSub(bundlerChanges),
      experimental,
      experimentalChunk,
    })
  }),
)

type Slot = {
  readonly plugin: Generation & {readonly id: Plugin.Id}
  readonly activation?: Activation
  readonly error?: string
}

type Activation = {
  readonly plugin: Generation
  readonly scope: Scope.Closeable
  failure?: {readonly error: string; readonly ref: string}
}

type PendingFailure = {
  readonly plugin: Generation
  readonly scope: Scope.Closeable
  readonly failure: State.Failure
  readonly refresh: Effect.Effect<void>
  readonly ref: string
  readonly release: Effect.Effect<void>
}

const servedChunks = Effect.fn('Plugin.serveChunks')(function* (
  entry: string,
  chunks: Chunks,
  roots: readonly string[],
) {
  const fs = yield* FileSystem.FileSystem
  return yield* Effect.forEach(
    closure(chunks, roots),
    (file) =>
      fs.readFile(path.join(path.dirname(entry), file)).pipe(
        Effect.mapError(() => Plugin.ChunkNotFound.make({file})),
        Effect.flatMap((bytes) => {
          const content = Buffer.from(bytes)
          return Hash.sha256(content) === chunks.files.get(file)?.sha256
            ? Effect.succeed({file, code: content.toString('utf8')})
            : Effect.fail(Plugin.ChunkNotFound.make({file}))
        }),
      ),
    {concurrency: 8},
  )
}, Effect.provide(NodeFileSystem.layer))

function closure(chunks: Chunks, roots: readonly string[]): readonly string[] {
  const visit = (order: readonly string[], file: string, trail: readonly string[]): readonly string[] => {
    if (order.includes(file) || trail.includes(file)) return order
    const imports = chunks.files.get(file)?.imports ?? []
    return [...imports.reduce((done, dependency) => visit(done, dependency, [...trail, file]), order), file]
  }
  return roots.reduce((order: readonly string[], root) => visit(order, root, []), [])
}

function slotInfo(slot: Slot): Plugin.Info {
  const failure = slot.activation?.failure ?? (slot.error === undefined ? undefined : {error: slot.error})
  return {
    id: slot.plugin.id,
    source: slot.plugin.source ?? {type: 'builtin'},
    state: failure === undefined ? {status: 'active'} : {status: 'failed', ...failure},
    features: slot.plugin.features ?? {server: true},
    ...(slot.plugin.options === undefined ? {} : {options: slot.plugin.options}),
  }
}

function describeLoadFailure(error: Error) {
  if (!EvlogError.isEvlogError(error)) return `failed to load plugin: ${error.name}: ${error.message}`
  if (pluginHostErrors.SETUP_FAILED.is(error) && error.cause instanceof Error)
    return error.cause.stack ?? error.cause.toString()
  const failure = `failed to load plugin: ${error.code}: ${error.message}`
  return error.fix === undefined ? failure : `${failure} (${error.fix})`
}

type TransformChain = {readonly result: TransformedCode | undefined; readonly changes: number}

function readCode(answer: BundlerCode): TransformedCode | undefined {
  if (answer === null || answer === undefined) return undefined
  return typeof answer === 'string' ? {code: answer} : answer
}

function runHook<Answer>(hook: BundlerHook, plugin: string, module: string, run: () => Effect.Effect<Answer, unknown>) {
  return Effect.suspend(run).pipe(
    Effect.catchCause((cause) => {
      const failure = Cause.squash(cause)
      const known = catalogError(failure)
      if (known) return Effect.fail(known)
      const reason = failure instanceof Error ? failure.message : String(failure)
      return Effect.fail(
        pluginHostErrors.BUNDLER_HOOK_FAILED({
          hook,
          plugin,
          module,
          reason,
          ...causeFrom(failure),
        }),
      )
    }),
  )
}

function firstAnswer<Answer>(
  registrations: readonly BundlerRegistration[],
  ask: (registration: BundlerRegistration) => Effect.Effect<Answer | null | undefined, EvlogError>,
) {
  return Effect.reduce(
    registrations,
    (): Answer | null => null,
    (found, registration) =>
      found === null ? ask(registration).pipe(Effect.map((answer) => answer ?? null)) : Effect.succeed(found),
  )
}
