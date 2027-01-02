import {uniq} from 'es-toolkit'
import {hostname} from 'node:os'
import type {EvlogError} from 'evlog'
import {dirname, join} from 'node:path'
import {Log} from '@internal/log/effect'
import * as Tab from '../../core/tab/tab.js'
import * as Job from '../../core/job/job.js'
import * as EventFeed from '../event-feed.js'
import type {HarnessAdapter} from '@conciv/harness'
import type {createChatPlane} from '../../index.js'
import type {ConcivDb} from '../../db/connection.js'
import {AbsolutePath} from '@conciv/protocol/schema'
import {parseInput} from '../../util/parse-input.js'
import {provideSessions} from './plugin-sessions.js'
import * as Model from '@conciv/protocol/schema/model'
import type {ResolvedConcivConfig} from '../config.js'
import * as History from '../../core/history/history.js'
import {permissionSessions} from './permission-cards.js'
import {provideServersSource} from './servers-source.js'
import * as NodePath from '@effect/platform-node/NodePath'
import * as Bundler from '@conciv/protocol/schema/bundler'
import * as TabCore from '@conciv/backend-app-api/core/tab'
import * as TabProjector from '../../core/tab/projector.js'
import * as DatabaseHome from '../../core/database/home.js'
import type {EngineObservability} from './observability.js'
import {FetchHttpClient, type HttpClient} from 'effect/http'
import {buildHarnessMenuEntry} from '../api/rpc/sessions.js'
import type {ConcivConfig} from '@conciv/types/config-types'
import {devServerAddress} from '../../core/tab/dev-server.js'
import type {HarnessModel} from '@conciv/types/harness-types'
import * as Identifier from '@conciv/protocol/schema/identifier'
import * as LogStore from '../../util/observability/log-store.js'
import {provideInstructionEntries} from './instruction-entries.js'
import corePackage from '../../../package.json' with {type: 'json'}
import type {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import {LogsAttributesInput, LogsQueryInput} from '@conciv/protocol'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {LogSettings, makeUnitRuntime, unit} from '@internal/log/server'
import * as NodeChildProcessSpawner from '@effect/platform-node/NodeChildProcessSpawner'
import type {EngineServices, PluginHost as PluginHostRuntime} from '../api/rpc/mount.js'
import type {Plugin as EffectPlugin, Services} from '@conciv/backend-plugin-api/effect/plugin'
import {
  ConfigAgentPlugin,
  DatabaseLayer,
  FileSystem,
  FileSystemSearch,
  ImageLayer,
  PluginInternal,
  Ripgrep,
  RipgrepBinary,
  SessionInbox,
  SessionProjector,
  SkillInstructions,
} from '../../index.js'
import {
  ConfigProvider,
  Context,
  Effect,
  Exit,
  Layer,
  ManagedRuntime,
  PlatformError,
  FileSystem as PlatformFileSystem,
  Queue,
  Result,
  Schedule,
  Schema,
  Scope,
  Stream,
  Tracer,
} from 'effect'
import {
  Agent,
  App,
  Bus,
  ConfigPluginSource,
  ConfigPolicy,
  EffectFlock,
  EventJournalDrizzle,
  Form,
  FSUtil,
  Global,
  Model as HostModel,
  InstancePlugins,
  Integration,
  KV,
  Location,
  ManagedPolicy,
  Mcp,
  Npm,
  Permission,
  PermissionSaved,
  Plugin,
  PluginHooks,
  PluginHost,
  PluginSupervisor,
  PluginUpdate,
  Rpc,
  SdkPlugins,
  Session,
  Skill,
  Tool,
  Watcher,
} from '@conciv/backend-app-api'

export function provideBundlerSource(bundler: Bundler.BundlerBridge | undefined) {
  return Layer.succeed(PluginHost.BundlerSource, bundler)
}

function provideTabFacts(input: Pick<PluginRuntimeInput, 'bundler' | 'cwd' | 'unauthorizedPages'>) {
  return Layer.succeed(
    TabCore.Facts,
    TabCore.Facts.of({
      root: input.cwd,
      address: devServerAddress(input.bundler),
      unauthorized: Effect.sync(() => input.unauthorizedPages()),
    }),
  )
}

function diagnostics(subscribe: NonNullable<Bundler.BundlerBridge['subscribe']>) {
  return Stream.callback<Bundler.Diagnostic>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => subscribe((diagnostic) => Queue.offerUnsafe(queue, diagnostic))),
      (unsubscribe) => Effect.sync(unsubscribe),
    ),
  )
}

const followDiagnostics = Effect.fn('core.bundler.followDiagnostics')(function* (
  bundler: Bundler.BundlerBridge | undefined,
) {
  const subscribe = bundler?.subscribe?.bind(bundler)
  if (subscribe === undefined) return
  const bus = yield* Bus.Service
  yield* diagnostics(subscribe).pipe(
    Stream.runForEach((diagnostic) => bus.publish(Bundler.Event.Diagnostic, {diagnostic})),
    Effect.updateContext((context: Context.Context<never>) => Context.omit(Tracer.ParentSpan)(context)),
    Effect.forkScoped,
  )
})

export function publishBundlerDiagnostics(bundler: Bundler.BundlerBridge | undefined) {
  return Layer.effectDiscard(followDiagnostics(bundler))
}

export function provideEditorSource(openInEditor: (file: string, line?: number, column?: number) => void) {
  return Layer.succeed(PluginHost.EditorSource, openInEditor)
}

export function provideLogsSource() {
  return Layer.effect(
    PluginHost.LogsSource,
    Effect.gen(function* () {
      const store = yield* LogStore.Service
      const settings = yield* LogSettings.Service
      return PluginHost.LogsSource.of({
        query: (input) =>
          parseInput(LogsQueryInput, input).pipe(
            Effect.flatMap((parsed) => LogStore.queryStored(store, settings, parsed)),
          ),
        attributes: (input) => parseInput(LogsAttributesInput, input).pipe(Effect.flatMap(store.attributes)),
        tail: store.tail,
        level: settings.changes,
      })
    }),
  )
}

export function provideApp(inspectable: () => boolean) {
  return Layer.succeed(App.Service, App.make({version: corePackage.version, inspectable}))
}

export function provideConfiguredPolicies(policies: ConcivConfig['policies']) {
  return Layer.effect(
    ManagedPolicy.ConfiguredPolicies,
    Schema.decodeUnknownEffect(Schema.Array(ConfigPolicy.Info))(policies ?? []).pipe(Effect.orDie),
  )
}

export function provideConfiguredPermissions(permissions: ResolvedConcivConfig['permissions']) {
  return Layer.succeed(ConfigAgentPlugin.ConfiguredPermissions, permissions)
}

const isTransientErrno = Schema.is(Schema.Struct({code: Schema.Literals(['EMFILE', 'ENFILE', 'EAGAIN', 'EBUSY'])}))

const isTransientMkdirError = (error: PlatformError.PlatformError): boolean => isTransientErrno(error.reason.cause)

const makeRoots = Effect.fn('core.globalRoots.make')(function* (roots: Global.Interface) {
  const files = yield* PlatformFileSystem.FileSystem
  yield* Effect.forEach(
    [roots.cache, roots.config, roots.state, roots.log],
    (directory) =>
      files
        .makeDirectory(directory, {recursive: true})
        .pipe(Effect.retry({while: isTransientMkdirError, schedule: Schedule.exponential('50 millis'), times: 5})),
    {discard: true},
  )
}, Effect.orDie)

export function provideGlobalRoots(home: string) {
  const roots = {cache: join(home, 'cache'), config: home, state: join(home, 'state'), log: join(home, 'log')}
  return Layer.unwrap(makeRoots(roots).pipe(Effect.as(Global.layerWith(roots))))
}

function harnessModelInfo(harnessId: string, model: HarnessModel): HostModel.Info {
  const defaults = HostModel.Info.default(
    HostModel.Info.fields.providerId.make(harnessId),
    HostModel.Info.fields.id.make(model.id),
  )
  return {
    ...defaults,
    name: model.name,
    enabled: model.disabled !== true,
    limit: {context: model.contextWindow ?? defaults.limit.context, output: 0},
    variants: (model.efforts ?? []).map((effort) => ({
      id: HostModel.Info.fields.variants.value.fields.id.make(effort),
      settings: {effort},
    })),
  }
}

const listedModels = Effect.fn('core.models.list')(function* (harness: HarnessAdapter) {
  yield* Effect.annotateCurrentSpan({harness: harness.id})
  const entry = yield* buildHarnessMenuEntry(harness)
  const all = entry.models.map((model) => harnessModelInfo(harness.id, model))
  return {all, available: all.filter((model) => model.enabled), defaultModel: entry.defaultModel}
})

export function provideHarnessModels(harness: HarnessAdapter) {
  return Layer.succeed(
    HostModel.Service,
    HostModel.Service.of({
      available: (types) =>
        listedModels(harness).pipe(
          Effect.map(({available}) =>
            types === undefined || types.length === 0
              ? available
              : uniq(types).flatMap((type) => available.filter((model) => (model.type ?? 'chat') === type)),
          ),
        ),
      default: () =>
        listedModels(harness).pipe(
          Effect.map(({all, available, defaultModel}) => {
            const requested = all.find((model) => model.id === defaultModel)
            return requested?.enabled ? requested : available[0]
          }),
        ),
    }),
  )
}

export type PluginRuntimeInput = {
  parent: Tracer.Span
  updateRoutes: Context.Service.Shape<typeof Rpc.PublishRoutes>
  db: ConcivDb
  cwd: string
  home: string
  homeDatabase: DatabaseHome.HomeDatabase
  engineId: string
  ids: Identifier.Maker
  config: Pick<ResolvedConcivConfig, 'plugins' | 'policies' | 'permissions' | 'historyRetention'>
  plugins: readonly EffectPlugin<Services>[]
  httpClient: Layer.Layer<HttpClient.HttpClient> | undefined
  harness: HarnessAdapter
  bundler: Bundler.BundlerBridge | undefined
  unauthorizedPages: () => ReadonlyArray<BrowserTab>
  openInEditor: (file: string, line?: number, column?: number) => void
  sessions: Parameters<typeof provideSessions>[0]
  configProvider: ConfigProvider.ConfigProvider
  clock: Layer.Layer<never> | undefined
  observability: EngineObservability['context']
  inspectable: () => boolean
}

const VCS_MARKERS = [
  {type: 'git', marker: '.git'},
  {type: 'hg', marker: '.hg'},
]

function ancestors(directory: string): string[] {
  const parent = dirname(directory)
  return parent === directory ? [directory] : [directory, ...ancestors(parent)]
}

const detectVcs = Effect.fn('core.location.detectVcs')(function* (directory: string) {
  const files = yield* PlatformFileSystem.FileSystem
  const candidates = ancestors(directory).flatMap((folder) =>
    VCS_MARKERS.map((candidate) => ({type: candidate.type, store: join(folder, candidate.marker)})),
  )
  for (const candidate of candidates) {
    const found = yield* Effect.result(files.exists(candidate.store))
    if (Result.isFailure(found)) {
      yield* Log.error('The repository marker could not be checked', {path: candidate.store, cause: found.failure})
      return undefined
    }
    if (found.success) return {type: candidate.type, store: AbsolutePath.make(candidate.store)}
  }
  return undefined
})

function locationLayer(cwd: string) {
  const info = Schema.decodeSync(Location.Info)({directory: cwd, project: {id: cwd, directory: cwd, canonical: cwd}})
  return Layer.effect(Location.Service, detectVcs(cwd).pipe(Effect.map((vcs) => Location.Service.of({...info, vcs}))))
}

function pluginHostLayer(input: PluginRuntimeInput) {
  const engineFlock = EffectFlock.layer({pid: process.pid, hostname: hostname()})
  return Layer.mergeAll(
    Plugin.layer,
    SdkPlugins.layer,
    InstancePlugins.bound([], {post: input.plugins}),
    PluginUpdate.layer,
    ConfigPluginSource.layer,
  ).pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        Tool.layer,
        Permission.layer,
        SkillInstructions.layer,
        SessionProjector.layer,
        provideInstructionEntries,
      ),
    ),
    Layer.provideMerge(
      Layer.mergeAll(
        Agent.layer,
        Mcp.layer,
        PermissionSaved.layer,
        permissionSessions(input.db),
        Skill.layer,
        Form.layer,
        Integration.layer.pipe(
          Layer.provideMerge(DatabaseHome.credentialLayer(input.homeDatabase)),
          Layer.provide(engineFlock),
        ),
      ),
    ),
    Layer.provideMerge(Layer.mergeAll(PluginHooks.layer, ImageLayer.layer)),
    Layer.provideMerge(
      Layer.mergeAll(
        Rpc.layer.pipe(Layer.provide(Layer.succeed(Rpc.PublishRoutes, input.updateRoutes))),
        KV.layer,
        EventFeed.layer,
        FileSystem.layer.pipe(
          Layer.provide(FileSystemSearch.defaultLayer),
          Layer.provide(Ripgrep.layer),
          Layer.provide(RipgrepBinary.layer),
        ),
        publishBundlerDiagnostics(input.bundler),
      ),
    ),
    Layer.provideMerge(Tab.layer.pipe(Layer.provide(TabProjector.layer))),
    Layer.provideMerge(Job.layer),
    Layer.provideMerge(History.layer(input.config.historyRetention)),
    Layer.provideMerge(provideSessions(input.sessions)),
    Layer.provideMerge(SessionInbox.layer),
    Layer.provideMerge(Bus.configured()),
    Layer.provideMerge(EventJournalDrizzle.layerDrizzle),
    Layer.provideMerge(
      Layer.mergeAll(
        locationLayer(input.cwd),
        Layer.succeed(Identifier.Service, input.ids),
        provideApp(input.inspectable),
        provideServersSource({home: input.home, engineId: input.engineId}),
        provideBundlerSource(input.bundler),
        provideTabFacts(input),
        provideEditorSource(input.openInEditor),
        provideLogsSource(),
        provideConfiguredPolicies(input.config.policies),
        provideConfiguredPermissions(input.config.permissions),
        Layer.succeed(ConfigPluginSource.ConfiguredPlugins, input.config.plugins),
        provideHarnessModels(input.harness),
        Watcher.layer().pipe(Layer.orDie, Layer.provide(Watcher.nativeLayer)),
        Npm.layer.pipe(Layer.provide(engineFlock)),
      ),
    ),
    Layer.provideMerge(FSUtil.layer),
    Layer.provideMerge(
      Layer.mergeAll(
        DatabaseLayer.configuredClient(input.db),
        NodeFileSystem.layer,
        NodePath.layer,
        NodeChildProcessSpawner.layer.pipe(Layer.provide(Layer.mergeAll(NodeFileSystem.layer, NodePath.layer))),
        input.httpClient ?? FetchHttpClient.layer,
        ConfigProvider.layer(input.configProvider),
      ),
    ),
    Layer.provideMerge(Layer.succeedContext(input.observability)),
  )
}

type SessionPrompt = PluginHooks.Domains['session']['prompt']
type RequestHook = Parameters<typeof createChatPlane>[0]['context']
type SessionRequest = Parameters<RequestHook>[1]

function modelRef(model: SessionRequest['model']): Model.Ref {
  return {
    id: Model.Id.make(model.id),
    providerId: Model.Ref.fields.providerId.make(model.providerId),
    ...(model.variant === undefined ? {} : {variant: Model.VariantId.make(model.variant)}),
  }
}

export type PluginRuntime = {
  runtime: PluginHostRuntime
  supervise: Effect.Effect<void, EvlogError>
  dispose: Effect.Effect<void>
  awaitActivation: () => Promise<void>
  prompt: (event: SessionPrompt) => Effect.Effect<SessionPrompt, EvlogError>
  promptHooked: Effect.Effect<boolean, EvlogError>
  context: RequestHook
  closeRpc: Effect.Effect<void, never, EngineServices>
  closePlugins: Effect.Effect<void, never, EngineServices>
  closePermissions: Effect.Effect<void, never, EngineServices>
}

export function makePluginRuntime(input: PluginRuntimeInput): PluginRuntime {
  const managed = ManagedRuntime.make(
    pluginHostLayer(input).pipe(Layer.provideMerge(input.clock ?? Layer.empty), Layer.withParentSpan(input.parent)),
  )
  const supervised = Scope.forkUnsafe(managed.scope, 'sequential')
  const units = makeUnitRuntime(managed)
  const runtime: PluginHostRuntime = {
    ...units,
    context: managed.context,
    contextEffect: managed.contextEffect,
    scope: managed.scope,
    dispose: managed.dispose,
  }
  return {
    runtime,
    dispose: managed.disposeEffect,
    supervise: managed.contextEffect.pipe(
      Effect.flatMap((services) =>
        Layer.buildWithScope(PluginSupervisor.layer.pipe(Layer.provide(PluginInternal.layer)), supervised).pipe(
          Effect.provideContext(services),
        ),
      ),
      Effect.asVoid,
      Effect.withSpan('Engine.supervisePlugins'),
    ),
    awaitActivation: () => runtime.runUnit('plugins.await-activation', Plugin.awaitActivation),
    prompt: (event) =>
      managed.contextEffect.pipe(
        Effect.flatMap((services) =>
          Plugin.awaitActivation.pipe(
            Effect.andThen(PluginHooks.Service.use((hooks) => hooks.trigger('session', 'prompt', event))),
            unit('session.prompt'),
            Effect.provide(services),
          ),
        ),
      ),
    promptHooked: managed.contextEffect.pipe(
      Effect.flatMap((services) =>
        Plugin.awaitActivation.pipe(
          Effect.andThen(PluginHooks.Service.use((hooks) => hooks.has('session', 'prompt'))),
          unit('session.prompt'),
          Effect.provide(services),
        ),
      ),
    ),
    context: (name, request) =>
      managed.contextEffect.pipe(
        Effect.flatMap((services) =>
          Plugin.awaitActivation.pipe(
            Effect.andThen(Session.Service.use((sessions) => sessions.get(request.sessionId))),
            Effect.flatMap((session) =>
              PluginHooks.Service.use((hooks) =>
                hooks.trigger('session', name, {
                  ...request,
                  sessionId: session.id,
                  model: modelRef(request.model),
                  agent: Agent.Id.make(session.agent ?? Agent.defaultId),
                }),
              ),
            ),
            unit('session.context'),
            Effect.provide(services),
          ),
        ),
      ),
    closeRpc: Rpc.Service.use((rpc) => rpc.close),
    closePlugins: Scope.close(supervised, Exit.void),
    closePermissions: Permission.Service.use((permission) => permission.close),
  }
}
