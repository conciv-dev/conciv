import {EvlogError} from 'evlog'
import * as Bus from '../bus.js'
import * as Plugin from '../plugin.js'
import * as SdkPlugins from './sdk.js'
import {Log} from '@internal/log/effect'
import * as PluginModule from './module.js'
import * as PluginUpdate from './update.js'
import * as InstancePlugins from './instance.js'
import {LogSettings, unit} from '@internal/log/server'
import {engineErrors, pluginHostErrors} from '@conciv/errors'
import * as PluginSchema from '@conciv/protocol/schema/plugin'
import * as ConfigPluginSource from '../config/plugin/source.js'
import {Cause, Context, Effect, Layer, Option, Path, Queue, Schema, Stream} from 'effect'

export interface Builtins {
  readonly pre: readonly Plugin.Generation[]
  readonly post: readonly Plugin.Generation[]
  readonly guarded: ReadonlySet<string>
}

export const BuiltinPlugins = Context.Service<Builtins>('@conciv/PluginSupervisor/BuiltinPlugins')

const noBuiltins = (): Builtins => ({pre: [], post: [], guarded: new Set()})

const isLoadError = (error: unknown): error is EvlogError =>
  EvlogError.isEvlogError(error) && pluginHostErrors._codes.some((code) => code === error.code)

type Loaded =
  | Effect.Success<ReturnType<Effect.Success<ReturnType<typeof PluginModule.make>>['load']>>
  | {readonly error: string; readonly ref: string; readonly unreadable: boolean}

function loadFailure(target: string, cause: Cause.Cause<unknown>) {
  const ref = `err_${crypto.randomUUID().slice(0, 8)}`
  const error = Cause.squash(cause)
  if (Cause.hasInterruptsOnly(cause)) return Effect.interrupt
  return Log.error('Plugin loading failed', {target, ref, detail: Cause.pretty(cause), cause}).pipe(
    Effect.as({
      error:
        isLoadError(error) || engineErrors.PLUGIN_SOURCE_FAILED.is(error) ? error.message : 'Plugin failed to load',
      ref,
      unreadable:
        engineErrors.PLUGIN_SOURCE_FAILED.is(error) ||
        pluginHostErrors.TARGET_READ_FAILED.is(error) ||
        pluginHostErrors.TARGET_UNREADABLE.is(error),
    }),
  )
}

const resolve = Effect.fn('PluginSupervisor.resolve')(function* (
  modules: Effect.Success<ReturnType<typeof PluginModule.make>>,
  pre: readonly Plugin.Generation[],
  post: readonly Plugin.Generation[],
  operations: readonly ConfigPluginSource.Operation[],
  install: boolean,
  running: ReadonlyMap<string, Plugin.Generation>,
  guarded: ReadonlySet<string>,
  reused?: ReadonlyMap<string, Loaded>,
) {
  const loadTarget = (operation: Extract<ConfigPluginSource.Operation, {type: 'add'}>) =>
    modules
      .load(operation, {install, running: running.get(operation.target)?.features})
      .pipe(Effect.catchCause((cause) => loadFailure(operation.target, cause)))
  const loads = new Map<string, Loaded>()
  const matches = (selector: string, target: string) =>
    selector === '*' || (selector.endsWith('.*') ? target.startsWith(selector.slice(0, -1)) : selector === target)
  const definitions = [...pre, ...post]
  const enabled = new Set(definitions.map((plugin) => plugin.id))
  const packages = new Map<string, Plugin.Generation>()
  const pending = new Set<string>()
  const failures = new Map<string, Plugin.Failure>()
  const plugins = () => [...definitions, ...packages.values()]
  const disable = (selector: string) => {
    if (selector === '*') failures.clear()
    plugins()
      .filter((plugin) => matches(selector, plugin.id) && !guarded.has(plugin.id))
      .forEach((plugin) => enabled.delete(plugin.id))
  }

  const failedLoad = (target: string, plugin: Extract<Loaded, {error: string}>) => {
    failures.set(target, {
      source: PluginModule.source(target),
      state: {status: 'failed', error: plugin.error, ref: plugin.ref},
      features: {server: true},
    })
    const retained = packages.get(target) ?? running.get(target)
    if (!retained) return
    if (plugin.unreadable) {
      enabled.delete(retained.id)
      packages.delete(target)
      return
    }
    packages.set(target, retained)
    enabled.add(retained.id)
  }

  for (const operation of operations) {
    if (operation.type === 'remove') {
      disable(operation.target)
      continue
    }

    const matched = plugins().filter((plugin) => matches(operation.target, plugin.id))
    const selectsPlugins =
      matched.length > 0 ||
      operation.target === '*' ||
      operation.target.endsWith('.*') ||
      operation.target.startsWith('conciv.')
    if (selectsPlugins) {
      matched.forEach((plugin) => enabled.add(plugin.id))
      continue
    }

    const plugin = reused?.get(operation.target) ?? (yield* loadTarget(operation))
    loads.set(operation.target, plugin)
    if ('blocked' in plugin) {
      const previous = packages.get(operation.target)
      if (previous) enabled.delete(previous.id)
      packages.delete(operation.target)
      failures.delete(operation.target)
      continue
    }
    if ('pending' in plugin) {
      pending.add(operation.target)
      continue
    }
    if ('error' in plugin) {
      failedLoad(operation.target, plugin)
      continue
    }
    failures.delete(operation.target)
    const previous = packages.get(operation.target)
    if (previous) enabled.delete(previous.id)
    packages.set(operation.target, plugin)
    enabled.add(plugin.id)
  }

  const configured = (plugin: Plugin.Generation): Plugin.Generation => {
    const entry = operations.findLast((operation) => operation.type === 'add' && operation.target === plugin.id)
    if (entry?.type !== 'add') return plugin
    return {
      ...plugin,
      revision: JSON.stringify([plugin.revision, entry.options]),
      options: Option.getOrUndefined(Schema.decodeUnknownOption(PluginSchema.Options)(entry.options)),
      effect: (host) => plugin.effect({...host, options: entry.options}),
    }
  }
  const ordered = [
    ...pre.filter((plugin) => enabled.has(plugin.id)).map(configured),
    ...[...packages.values()].filter((plugin) => enabled.has(plugin.id)),
    ...post.filter((plugin) => enabled.has(plugin.id)).map(configured),
  ]
  const duplicate = (plugin: Plugin.Generation, index: number) =>
    ordered.findIndex((other) => other.id === plugin.id) !== index
  return {
    loads,
    plugins: ordered.filter((plugin, index) => !duplicate(plugin, index)),
    packages: new Map([...packages].filter(([, plugin]) => enabled.has(plugin.id))),
    failures: [
      ...failures.values(),
      ...ordered.filter(duplicate).map((plugin) => ({
        id: Plugin.Id.make(plugin.id),
        source: plugin.source ?? {type: 'builtin' as const},
        state: {status: 'failed' as const, error: `Duplicate plugin ID: ${plugin.id}`},
        features: plugin.features ?? {server: true as const},
      })),
    ],
    pending: [...pending],
  }
})

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const path = yield* Path.Path
    const registry = yield* Plugin.Service
    const logSettings = yield* LogSettings.Service
    const sdk = yield* SdkPlugins.Service
    const instance = yield* InstancePlugins.Service
    const sources = yield* ConfigPluginSource.Service
    const modules = yield* PluginModule.make()
    const bus = yield* Bus.Service
    const updates = yield* PluginUpdate.Service
    const internal = Option.getOrElse(yield* Effect.serviceOption(BuiltinPlugins), noBuiltins)
    let release: Effect.Effect<void> | undefined = yield* registry.hold()
    yield* Effect.addFinalizer(() => release ?? Effect.void)
    yield* Effect.addFinalizer(registry.close)
    let packages = new Set<string>()
    let running = new Map<string, Plugin.Generation>()
    let outdated = new Set<string>()
    const updating = new Set<string>()
    let generation = 0
    let observed = 0

    const activate = Effect.fn('PluginSupervisor.activate')(function* () {
      const current = ++generation
      const pre = [...internal.pre, ...instance.builtin.pre(), ...sdk.all(), ...instance.all()]
      const post = [...internal.post, ...instance.builtin.post()]
      const operations = yield* sources.operations(new Set(running.keys()))
      const immediate = yield* resolve(modules, pre, post, operations, false, running, internal.guarded)
      const source = (pluginSource: Plugin.Source) =>
        pluginSource.type === 'package'
          ? {
              ...pluginSource,
              ...(outdated.has(pluginSource.target) ? {outdated: true as const} : {}),
              ...(updating.has(pluginSource.target) ? {updating: true as const} : {}),
            }
          : pluginSource
      const apply = (resolved: typeof immediate) =>
        registry.activate(
          resolved.plugins.map((plugin) => (plugin.source ? {...plugin, source: source(plugin.source)} : plugin)),
          resolved.failures.map((failure) => ({...failure, source: source(failure.source)})),
        )
      yield* apply(immediate)
      const resolved = immediate.pending.length
        ? yield* resolve(
            modules,
            pre,
            post,
            operations,
            true,
            running,
            internal.guarded,
            new Map([...immediate.loads].filter(([target]) => path.isAbsolute(target))),
          )
        : immediate
      if (resolved !== immediate) yield* apply(resolved)
      running = resolved.packages
      const targets = new Set(
        [...resolved.plugins, ...resolved.failures].flatMap((plugin) =>
          plugin.source?.type === 'package' ? [plugin.source.target] : [],
        ),
      )
      packages = targets
      yield* Effect.forEach(
        targets,
        (target) => updates.check(target).pipe(Effect.map((available) => [target, available] as const)),
        {concurrency: 'unbounded'},
      ).pipe(
        Effect.flatMap((checked) => {
          if (current !== generation) return Effect.void
          const next = new Set(checked.flatMap(([target, available]) => (available ? [target] : [])))
          if (next.size === outdated.size && [...next].every((target) => outdated.has(target))) return Effect.void
          outdated = next
          return apply(resolved)
        }),
        unit('plugins.update-check'),
        Effect.provideService(LogSettings.Service, logSettings),
        Effect.forkScoped({startImmediately: true}),
      )
    })
    const triggers = yield* Effect.acquireRelease(Queue.sliding<number>(1), Queue.shutdown)
    const notify = Effect.gen(function* () {
      observed++
      if (!release) release = yield* registry.hold()
      yield* Queue.offer(triggers, observed)
    })
    const watch = <A>(stream: Stream.Stream<A>) =>
      stream.pipe(
        Stream.runForEach(() => notify),
        Effect.forkScoped({startImmediately: true}),
      )
    yield* watch(sources.changes())
    yield* watch(modules.changes())
    yield* watch(Stream.fromEffectRepeat(Effect.sleep('24 hours')))
    yield* watch(bus.subscribe([SdkPlugins.Updated]))
    yield* watch(
      updates.changes().pipe(
        Stream.filter((update) => packages.has(update.target)),
        Stream.tap((update) =>
          Effect.sync(() => {
            if (update.outdated) outdated.add(update.target)
            if (!update.outdated) outdated.delete(update.target)
            if (update.updating) updating.add(update.target)
            if (!update.updating) updating.delete(update.target)
          }),
        ),
      ),
    )
    yield* Stream.concat(Stream.succeed(0), Stream.fromQueue(triggers).pipe(Stream.debounce('100 millis'))).pipe(
      Stream.runForEach((target) =>
        Effect.gen(function* () {
          yield* activate().pipe(Effect.catchCause((cause) => Log.error('failed to reload plugins', {cause})))
          if (observed !== target) return
          const settled = release
          release = undefined
          if (settled) yield* settled
        }).pipe(unit('plugins.activate'), Effect.provideService(LogSettings.Service, logSettings)),
      ),
      Effect.forkScoped({startImmediately: true}),
    )
  }),
)
