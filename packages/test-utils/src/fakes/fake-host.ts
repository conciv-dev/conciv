import * as Activate from '@conciv/backend-app-api/core/plugin/activate'
import * as Agent from '@conciv/backend-app-api/core/agent'
import * as App from '@conciv/backend-app-api/core/app'
import * as Bus from '@conciv/backend-app-api/core/bus'
import * as EventJournalMemory from '@conciv/backend-app-api/core/event/journal-memory'
import * as Image from '@conciv/backend-app-api/core/image'
import * as Integration from '@conciv/backend-app-api/core/integration'
import * as Job from '@conciv/backend-app-api/core/job'
import * as KV from '@conciv/backend-app-api/core/kv'
import * as Location from '@conciv/backend-app-api/core/location'
import * as Model from '@conciv/backend-app-api/core/model'
import * as Permission from '@conciv/backend-app-api/core/permission'
import * as PermissionSaved from '@conciv/backend-app-api/core/permission/saved'
import * as PluginHooks from '@conciv/backend-app-api/core/plugin/hooks'
import * as PluginHost from '@conciv/backend-app-api/core/plugin/host'
import type {BundlerRegistration, BundlerRegistry} from '@conciv/backend-app-api/core/plugin/service'
import * as Rpc from '@conciv/backend-app-api/core/rpc'
import * as Session from '@conciv/backend-app-api/core/session'
import * as InstructionEntry from '@conciv/backend-app-api/core/session/instruction-entry'
import * as Skill from '@conciv/backend-app-api/core/skill'
import * as State from '@conciv/backend-app-api/core/state'
import * as Tab from '@conciv/backend-app-api/core/tab'
import * as Tool from '@conciv/backend-app-api/core/tool'
import * as Global from '@conciv/backend-app-api/util/global'
import {FSUtil} from '@conciv/backend-app-api/util/fs-util'
import type {Plugin, Services} from '@conciv/backend-plugin-api/effect/plugin'
import type {SessionPrompt} from '@conciv/backend-plugin-api/effect/session'
import {pluginRpcError, type SessionMeta} from '@conciv/protocol'
import type {BrowserTabList} from '@conciv/protocol/schema/browser-tab'
import * as EventManifest from '@conciv/protocol/schema/event-manifest'
import * as Identifier from '@conciv/protocol/schema/identifier'
import * as PluginSchema from '@conciv/protocol/schema/plugin'
import type {PluginOptions} from '@conciv/protocol/options'
import type {Ruleset} from '@conciv/protocol/schema/permission'
import * as SessionSchema from '@conciv/protocol/schema/session'
import * as ToolSchema from '@conciv/protocol/schema/tool'
import {SessionId} from '@conciv/types/chat-types'
import {sessionErrors, tabErrors, testKitErrors} from '@conciv/errors'
import {evlogLoggerLayer, Log, logContext, LogSettings} from '@internal/log'
import {Cause, Context, Effect, Exit, Layer, Path, Predicate, Schema, Scope, Stream} from 'effect'
import {ChildProcessSpawner} from 'effect/process'
import {memoryFileSystem} from './fake-file-system.js'
import {fakeUiAgent} from './fake-ui-agent.js'
import type {ExecuteOutcome} from './fake-execute.js'
import type {FakePlugin} from './fake-types.js'

const ROOT = '/conciv'

type FakeHostInput = {
  readonly directory: string
  readonly logs: LogSettings.Interface
  readonly plugins: readonly FakePlugin[]
  readonly sessions: ReadonlyMap<string, SessionMeta>
  readonly tabs: {readonly list: (sessionId: string) => BrowserTabList; readonly sessions: () => readonly string[]}
  readonly publish: (type: string, data: Record<string, unknown>) => void
}

type FakeHostRpc = {readonly rpcId: string; readonly method: string; readonly input: unknown}

type FakeHostPrompt = {readonly sessionId: string; readonly messageId: string; readonly text: string}

type FakeHostCall = {
  readonly sessionId: string
  readonly toolCallId: string
  readonly name: string
  readonly input: unknown
}

export type FakeHost = {
  readonly listed: () => Promise<readonly PluginSchema.Info[]>
  readonly invoke: (call: FakeHostRpc, signal: AbortSignal | undefined) => Promise<unknown>
  readonly execute: (call: FakeHostCall, signal: AbortSignal) => Promise<ExecuteOutcome>
  readonly prompt: (prompt: FakeHostPrompt, signal: AbortSignal) => Promise<void>
  readonly idle: (sessionId: string) => void
  readonly publish: (type: string, data: Record<string, unknown>) => void
  readonly close: () => Promise<void>
}

function unsupported(domain: string) {
  return testKitErrors.FAKE_UNSUPPORTED({domain})
}

function refuse(domain: string) {
  return () => Effect.fail(unsupported(domain))
}

function crash(domain: string) {
  return () => Effect.die(unsupported(domain))
}

type SessionPlace = {readonly location: Location.Info; readonly permissions: Ruleset | undefined}

function sessionInfo(meta: SessionMeta, {location, permissions}: SessionPlace) {
  return {
    id: meta.id,
    projectId: undefined,
    cost: 0,
    tokens: {input: 0, output: 0, reasoning: 0, cache: {read: 0, write: 0}},
    time: {created: meta.updatedAt, updated: meta.updatedAt},
    title: meta.title,
    location: {directory: location.directory},
    ...(permissions === undefined ? {} : {permissions}),
  }
}

type SessionRules = {readonly location: Location.Info; readonly permissions: Map<string, Ruleset>}

function fakeSessions(input: FakeHostInput, {location, permissions}: SessionRules) {
  const found = (sessionId: string) =>
    Effect.fromNullishOr(input.sessions.get(sessionId)).pipe(
      Effect.mapError(() => sessionErrors.NOT_FOUND({sessionId})),
    )
  const session = Session.Service.of({
    list: () =>
      Effect.sync(() => ({
        data: [...input.sessions.values()].map((meta) =>
          sessionInfo(meta, {location, permissions: permissions.get(meta.id)}),
        ),
        cursor: {},
      })),
    create: refuse('session.create'),
    get: (sessionId) =>
      found(sessionId).pipe(
        Effect.map((meta) => sessionInfo(meta, {location, permissions: permissions.get(sessionId)})),
      ),
    remove: refuse('session.remove'),
    switchAgent: refuse('session.switchAgent'),
    switchModel: refuse('session.switchModel'),
    rename: refuse('session.rename'),
    setMetadata: refuse('session.setMetadata'),
    setPermissions: ({sessionId, permissions: rules}) =>
      found(sessionId).pipe(Effect.andThen(Effect.sync(() => permissions.set(sessionId, rules)))),
    compact: refuse('session.compact'),
    synthetic: refuse('session.synthetic'),
    wait: refuse('session.wait'),
    interrupt: crash('session.interrupt'),
    runs: {list: refuse('session.runs')},
  })
  const rules = Permission.PermissionSessions.of({
    get: (sessionId) =>
      Effect.sync(() => (input.sessions.has(sessionId) ? {permissions: permissions.get(sessionId)} : undefined)),
  })
  return Layer.mergeAll(Layer.succeed(Session.Service, session), Layer.succeed(Permission.PermissionSessions, rules))
}

function fakeTabs(input: FakeHostInput) {
  const list = (sessionId: string) => Effect.sync(() => input.tabs.list(sessionId))
  return Layer.succeed(
    Tab.Service,
    Tab.Service.of({
      open: crash('tabs.open'),
      update: refuse('tabs.update'),
      list,
      resolve: (sessionId, tabId) =>
        list(sessionId).pipe(
          Effect.flatMap(({tabs}) => {
            const chosen = tabId === undefined ? tabs[0] : tabs.find((tab) => tab.id === tabId)
            if (chosen !== undefined) return Effect.succeed(chosen)
            return Effect.fail(
              tabId === undefined || tabs.length === 0 ? tabErrors.NONE_OPEN() : tabErrors.UNKNOWN({tabId}),
            )
          }),
        ),
      sessions: () => Effect.sync(() => input.tabs.sessions().map((sessionId) => SessionId.parse(sessionId))),
      changes: Stream.die(unsupported('tabs.changes')),
    }),
  )
}

function fakeInstructionEntries() {
  const entries = new Map<string, Map<string, InstructionEntry.Info>>()
  const forSession = (sessionId: string) => entries.get(sessionId) ?? new Map<string, InstructionEntry.Info>()
  return Layer.succeed(
    InstructionEntry.Service,
    InstructionEntry.Service.of({
      list: (sessionId) => Effect.sync(() => [...forSession(sessionId).values()]),
      put: ({sessionId, key, value}) =>
        Effect.sync(() => {
          entries.set(sessionId, forSession(sessionId).set(key, {key, value}))
        }),
      remove: ({sessionId, key}) =>
        Effect.sync(() => {
          forSession(sessionId).delete(key)
        }),
    }),
  )
}

function unsupportedServices() {
  return Layer.mergeAll(
    Layer.succeed(
      Image.Service,
      Image.Service.of({transform: crash('image'), reload: crash('image'), normalize: refuse('image')}),
    ),
    Layer.succeed(
      Job.Service,
      Job.Service.of({
        get: crash('job'),
        start: crash('job'),
        wait: crash('job'),
        block: crash('job'),
        background: crash('job'),
        backgroundAll: crash('job'),
        cancel: crash('job'),
        cancelSession: crash('job'),
        pendingBackground: Effect.die(unsupported('job')),
        runningBackground: Effect.die(unsupported('job')),
        backgroundJobs: Effect.die(unsupported('job')),
        completeBackground: crash('job'),
        isCancelled: crash('job'),
        currentGeneration: crash('job'),
        prepareSubagentReport: crash('job'),
        recordSubagentReport: crash('job'),
        deleteBackgroundRow: crash('job'),
      }),
    ),
    Layer.succeed(
      Integration.Service,
      Integration.Service.of({
        transform: crash('integration'),
        reload: crash('integration'),
        revision: () => 0,
        get: refuse('integration'),
        list: refuse('integration'),
        connection: {
          active: refuse('integration'),
          resolve: refuse('integration'),
          key: refuse('integration'),
          external: refuse('integration'),
          activate: refuse('integration'),
          update: refuse('integration'),
          remove: refuse('integration'),
          status: crash('integration'),
        },
        oauth: {
          connect: refuse('integration'),
          status: refuse('integration'),
          complete: refuse('integration'),
          cancel: crash('integration'),
        },
        command: {connect: refuse('integration'), status: refuse('integration'), cancel: crash('integration')},
      }),
    ),
    Layer.succeed(PluginHost.ServersSource, {list: () => [], get: () => undefined}),
    Layer.succeed(PluginHost.BundlerSource, undefined),
    Layer.succeed(PluginHost.LogsSource, {
      query: refuse('logs'),
      attributes: refuse('logs'),
      tail: Stream.die(unsupported('logs')),
      level: Stream.die(unsupported('logs')),
    }),
    Layer.succeed(ChildProcessSpawner.ChildProcessSpawner, ChildProcessSpawner.make(crash('child processes'))),
  )
}

function hostLayer(input: FakeHostInput) {
  const permissions = new Map<string, Ruleset>()
  const location = Schema.decodeSync(Location.Info)({
    directory: input.directory,
    project: {id: input.directory, directory: input.directory, canonical: input.directory},
  })
  return Layer.mergeAll(Tool.layer, Permission.layer).pipe(
    Layer.provideMerge(Layer.mergeAll(Agent.layer, Skill.layer, PermissionSaved.layerMemory, fakeTabs(input))),
    Layer.provideMerge(Layer.mergeAll(Rpc.layer, PluginHooks.layer, KV.layerMemory, fakeInstructionEntries())),
    Layer.provideMerge(Bus.configured()),
    Layer.provideMerge(
      EventJournalMemory.layerMemory({sessionAlive: (sessionId) => Effect.sync(() => input.sessions.has(sessionId))}),
    ),
    Layer.provideMerge(
      Layer.mergeAll(
        Layer.succeed(Location.Service, location),
        Layer.succeed(App.Service, App.make({name: 'conciv', version: 'fake', channel: 'fake'})),
        Layer.succeed(Model.Service, {available: () => Effect.succeed([]), default: () => Effect.succeed(undefined)}),
        Layer.sync(Identifier.Service, Identifier.makeMaker),
        fakeSessions(input, {location, permissions}),
        unsupportedServices(),
        Global.layerWith({
          cache: `${ROOT}/cache`,
          config: `${ROOT}/config`,
          state: `${ROOT}/state`,
          log: `${ROOT}/log`,
        }),
        FSUtil.layer,
      ),
    ),
    Layer.provideMerge(Layer.mergeAll(memoryFileSystem(), Path.layer)),
    Layer.provideMerge(evlogLoggerLayer({service: 'conciv-engine', source: 'engine'}, input.logs.log)),
    Layer.provideMerge(Layer.succeed(LogSettings.Service, input.logs)),
  )
}

type Configured = {readonly plugin: Plugin<Services, Error>; readonly options: PluginOptions | undefined}

function configured(entry: FakePlugin): Configured {
  if ('effect' in entry) return {plugin: entry, options: undefined}
  const [plugin, options] = entry
  return {plugin: {...plugin, effect: (host) => plugin.effect({...host, options})}, options}
}

function pluginInfo({plugin, options}: Configured, error: string | undefined): PluginSchema.Info {
  return {
    id: PluginSchema.Id.make(plugin.id),
    source: {type: 'builtin'},
    state: error === undefined ? {status: 'active'} : {status: 'failed', error},
    features: {server: true},
    ...(options === undefined ? {} : {options}),
  }
}

function toolOutcome(exit: Exit.Exit<Tool.NormalizedResult, unknown>): ExecuteOutcome {
  if (Exit.isSuccess(exit)) {
    const text = exit.value.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n')
    return {kind: 'done', value: exit.value.output ?? (text === '' ? null : text)}
  }
  if (Cause.hasInterruptsOnly(exit.cause)) return {kind: 'stopped'}
  const error = Cause.squash(exit.cause)
  return {kind: 'failed', message: error instanceof Error ? error.message : String(error)}
}

export function startFakeHost(input: FakeHostInput): FakeHost {
  const scope = Scope.makeUnsafe()
  const stop = new AbortController()
  const entries = input.plugins.map(configured)
  const listing = {current: entries.map((entry) => pluginInfo(entry, undefined))}
  const bundler = State.create<BundlerRegistration[], BundlerRegistry>({
    name: 'bundler',
    initial: () => [],
    editor: (registrations) => ({add: (hooks, plugin) => registrations.push({plugin, hooks})}),
  })
  const activation = (plugin: Plugin<Services, Error>, own: Scope.Scope) =>
    Activate.activate({
      plugin,
      list: () => Effect.sync(() => listing.current),
      bundler: bundler.transform,
      scope: own,
      logs: (context, owner) => logContext(Context.add(context, LogSettings.Service, input.logs), owner),
    })
  const start = Effect.gen(function* () {
    const context = yield* Layer.buildWithScope(hostLayer(input), scope)
    const bus = Context.get(context, Bus.Service)
    yield* bus.listen((event) => {
      const data: unknown = event.data
      return event.type.startsWith('rpc.') && Predicate.isObject(data)
        ? Effect.sync(() => input.publish(event.type, {...data}))
        : Effect.void
    })
    yield* activation(fakeUiAgent, scope).pipe(Effect.provideContext(context))
    listing.current = yield* Effect.forEach(entries, (entry) =>
      Effect.gen(function* () {
        const own = yield* Scope.fork(scope)
        const exit = yield* activation(entry.plugin, own).pipe(
          Effect.provideContext(context),
          Effect.onExit((ended) => (Exit.isFailure(ended) ? Scope.close(own, ended) : Effect.void)),
          Effect.exit,
        )
        if (Exit.isSuccess(exit)) return pluginInfo(entry, undefined)
        return pluginInfo(entry, yield* Activate.loadFailure(entry.plugin.id, exit.cause))
      }),
    )
    return context
  }).pipe(Effect.onError((cause) => Scope.close(scope, Exit.failCause(cause))))
  const ready = Effect.runPromiseExit(start, {signal: stop.signal})
  const run = async <A, E>(
    effect: Effect.Effect<A, E, Layer.Success<ReturnType<typeof hostLayer>>>,
    signal?: AbortSignal,
  ): Promise<Exit.Exit<A, unknown>> => {
    const started = await ready
    if (Exit.isFailure(started)) return Exit.fail(testKitErrors.FAKE_HOST_FAILED({reason: Cause.pretty(started.cause)}))
    return Effect.runPromiseExitWith(started.value)(effect, signal === undefined ? undefined : {signal})
  }
  const background = <A, E>(name: string, effect: Effect.Effect<A, E, Layer.Success<ReturnType<typeof hostLayer>>>) => {
    void ready.then((started) => {
      if (Exit.isFailure(started)) return
      Effect.runForkWith(started.value)(
        effect.pipe(
          Effect.tapCause((cause) =>
            Cause.hasInterruptsOnly(cause)
              ? Effect.void
              : Log.error('a fake engine background step failed', {step: name, cause}),
          ),
          Effect.forkIn(scope),
        ),
      )
    })
  }
  return {
    listed: async () => {
      const exit = await run(Effect.sync(() => listing.current))
      if (Exit.isSuccess(exit)) return exit.value
      throw Cause.squash(exit.cause)
    },
    invoke: async ({rpcId, method, input: value}, signal) => {
      const exit = await run(
        Rpc.Service.use((rpc) => rpc.call(rpcId, method, value)).pipe(
          Effect.mapError(pluginRpcError),
          Effect.catchDefect(() => Effect.fail(pluginRpcError({type: 'rpc.internal', message: 'RPC call failed'}))),
        ),
        signal,
      )
      if (Exit.isSuccess(exit)) return exit.value
      throw Cause.squash(exit.cause)
    },
    execute: async (call, signal) =>
      toolOutcome(
        await run(
          Effect.gen(function* () {
            const {codeMode} = yield* Tool.Service.use((tools) => tools.snapshot())
            if (codeMode === undefined)
              return yield* Effect.fail(ToolSchema.makeError({message: `Unknown tool: ${call.name}`}))
            const ids = {
              sessionId: SessionSchema.Id.make(call.sessionId),
              agent: Agent.defaultId,
              messageId: undefined,
              id: ToolSchema.CallId.make(call.toolCallId),
            }
            return yield* codeMode.execute(call.name, call.input, {
              ...ids,
              origin: 'chat',
              client: null,
              clientSession: null,
              progress: () => Effect.void,
              permission: Permission.forCall(yield* Permission.Service, ids),
            })
          }),
          signal,
        ),
      ),
    prompt: async ({sessionId, messageId, text}, signal) => {
      const exit = await run(
        PluginHooks.Service.use((hooks) =>
          hooks.trigger('session', 'prompt', {
            sessionId: SessionId.parse(sessionId),
            messageId,
            prompt: {text},
            delivery: 'queue',
          } satisfies SessionPrompt),
        ),
        signal,
      )
      if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause)) throw Cause.squash(exit.cause)
    },
    idle: (sessionId) =>
      background(
        'idle hook',
        PluginHooks.Service.use((hooks) =>
          hooks.trigger('session', 'experimental.idle', {sessionId: SessionSchema.Id.make(sessionId), background: []}),
        ),
      ),
    publish: (type, data) => {
      const definition = EventManifest.Server.get(type)
      if (definition === undefined) return
      background(
        `${type} event`,
        Bus.Service.use((bus) =>
          Schema.decodeUnknownEffect(definition.data)(data).pipe(
            Effect.flatMap((decoded) => bus.publish(definition, decoded)),
          ),
        ),
      )
    },
    close: async () => {
      stop.abort()
      await ready
      await Effect.runPromise(Scope.close(scope, Exit.void))
    },
  }
}
