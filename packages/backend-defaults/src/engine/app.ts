import {z} from 'zod'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {SessionInbox} from '../index.js'
import {openDb} from '../db/connection.js'
import {EngineId} from './lib/engine-id.js'
import {readModel} from '../db/read-model.js'
import {rpcSocketGate} from './socket-gate.js'
import {LogsQueryInput} from '@conciv/protocol'
import {differenceBy, memoize} from 'es-toolkit'
import {Hono, type MiddlewareHandler} from 'hono'
import {parseInput} from '../util/parse-input.js'
import {HTTPException} from 'hono/http-exception'
import {makeHubInstaller} from './api/rpc/hub.js'
import {makeRpcRouter} from './api/rpc/router.js'
import {RPC_WS_PATH} from '@conciv/types/rpc-types'
import {savedLogs} from '@conciv/home/log-settings'
import type {ResolvedConcivConfig} from './config.js'
import {exposesPageData} from '../tools/log-level.js'
import {requireHarness} from './lib/require-harness.js'
import * as Tab from '@conciv/backend-app-api/core/tab'
import {engineCatalog} from './runtime/tool-catalog.js'
import {makeCoreRuntime} from './runtime/core-runtime.js'
import * as Settings from './settings/settings-storage.js'
import * as NodePath from '@effect/platform-node/NodePath'
import {harnessMcpServers} from './runtime/mcp-servers.js'
import {devServerAddress} from '../core/tab/dev-server.js'
import {corsMiddleware, type CorsVars} from './lib/cors.js'
import {makePluginRoutes} from './api/rpc/plugin-routes.js'
import {makeOutsideCalls} from './runtime/outside-calls.js'
import {assertToolName} from '@conciv/types/tool-call-types'
import type {EffectiveLogs} from '@conciv/types/config-types'
import type {Maker} from '@conciv/protocol/schema/identifier'
import {makeSessionPrimitives} from './runtime/primitives.js'
import {createPersistentPtys} from './pty/persistent-ptys.js'
import {readTabRows, type TabRowDeps} from './api/tab-rows.js'
import {type ServeFetch, upgradeWebSocket} from '@conciv/serve'
import type * as Bundler from '@conciv/protocol/schema/bundler'
import {followPermissionRows} from './runtime/permission-rows.js'
import {inSpan, scopedIsolateDriver, type Tracer} from '../ai.js'
import {type ShowPage, showPageOn} from '../core/tab/show-page.js'
import {GROUP_EXIT_TIMEOUT_MS} from '@conciv/harness/local-sandbox'
import {defaultConfigProvider} from './lib/default-config-provider.js'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Search, sessionSearchLayer} from './sessions/session-search.js'
import type {CoreRuntime, SessionScope} from './runtime/scope-types.js'
import {makeWidgetPageApp, WIDGET_PAGE_PATH} from './api/widget-page.js'
import mcpApp, {mcpCalled, type McpVars, readMcpBody} from './api/mcp.js'
import * as Watcher from '@conciv/backend-app-api/core/filesystem/watcher'
import {type HomeDatabase, openHomeDatabase} from '../core/database/home.js'
import {type HarnessAdapter, resolveHarnessModelsEffect} from '@conciv/harness'
import {idleFailedEvent, type RunLifecycle} from '@conciv/types/chat-event-types'
import {makePluginRuntime, type PluginRuntime} from './runtime/plugin-runtime.js'
import {readConcivHome, readProcessEnv, runWithProvider} from './lib/engine-env.js'
import {RPC_PREFIX, rpcFetchMiddleware, rpcWebsocketRoute} from '@conciv/serve/rpc'
import {carryEngineRouter, type EngineRouterBrand} from './api/rpc/engine-router.js'
import {type EngineObservability, openObservability} from './runtime/observability.js'
import {concivStateDir, removeSessionImages, sweepSessionImages} from '@conciv/home/state-dir'
import {concivSandboxToolNames, concivSandboxTools, type ConcivToolContext} from '../tools.js'
import type {Plugin as EffectPlugin, Services} from '@conciv/backend-plugin-api/effect/plugin'
import type {HarnessPermissionAsk, HarnessPermissionVerdict} from '@conciv/types/harness-types'
import {harnessRegistry, type HarnessRegistry, onPath, transcriptPathWithin} from '@conciv/harness'
import {type ChatContext, makeCallContext, type PluginHost, type RpcDeps} from './api/rpc/mount.js'
import {Bus, Database, Permission, Plugin, PluginHooks, SessionEvent, SessionSchema} from '@conciv/backend-app-api'
import {askForHarness, assertOutsideAgent, currentToolDomain, pluginInstructions} from './runtime/permission-cards.js'
import {
  type BrowserTabId,
  type ChatTool,
  HarnessModelSchema,
  type HarnessSessionId,
  type SessionId,
  type SessionRecord,
} from '@conciv/types/chat-types'
import {
  assistCapabilities,
  type ChatPlane,
  type CodeCapability,
  createChatPlane,
  type SessionPort,
  toolDomainCapabilities,
  type UnavailableTool,
} from '../index.js'
import {
  anonymousExternalRow,
  ensureAgentRow,
  ensureRow,
  nativeIdFor,
  recordActivity,
  recordedSessionIds,
  recordNativeId,
  recordSessionUsage,
  rowById,
  type RowScope,
  sessionsDeletedBefore,
} from './sessions/session-rows.js'
import {
  Cache,
  Cause,
  Clock,
  Config,
  ConfigProvider,
  Context,
  Duration,
  Effect,
  type Tracer as EffectTracer,
  Exit,
  Fiber,
  FiberHandle,
  FiberMap,
  FiberSet,
  FileSystem,
  Layer,
  Result,
  Scope,
  Semaphore,
  Stream,
} from 'effect'

import {Log} from '@internal/log/effect'
import type {OpenInEditor} from './editor/open.js'
import type {EngineRuntime} from './lib/logging.js'
import {EvlogError, type RequestLogger} from 'evlog'
import {writePrivateFile} from './lib/dev-endpoint.js'
import {ORPCInstrumentation} from '@orpc/opentelemetry'
import type {SimulationParts} from './lib/simulation.js'
import {forkRetentionCleanup} from '../util/retention.js'
import * as LogStore from '../util/observability/log-store.js'
import {contextUnitRuntime, LogSettings, requestUnits, unit, unitLog} from '@internal/log/server'
import {catalogError, causeFrom, engineErrors, engineRuntimeErrors, harnessErrors} from '@conciv/errors'
import {
  cancelCodeModeJobs,
  type CodeModeJob,
  type CodeModeWait,
  liveProgramJobs,
  makeCodeModePrograms,
  runCodeModeJob,
  WAIT_JOBS_MS,
  waitSessionJobs,
} from '../code-mode-job.js'
import {
  type ConnectionTrust,
  connectToken,
  engineMcpUrl,
  type GatedFetch,
  type LoginAnnouncement,
  makeAuthRouter,
  makeCodeStore,
  makeConnectionTrust,
  makeEngineGate,
  type TrustedBrowsers,
  watchTrustedBrowsers,
} from './engine-login.js'

type ServeBindings = Parameters<ServeFetch>[1]

const SavedModelsSchema = z.array(HarnessModelSchema)

type SavedModelsHarness = {harness: HarnessAdapter; settled: () => Effect.Effect<void>}

const readSaved = Effect.fn('core.sessions.readSavedModels')(function* (path: string) {
  const fs = yield* FileSystem.FileSystem
  const failed = (cause: unknown) => harnessErrors.CONFIG_READ_FAILED({path, ...causeFrom(cause)})
  const raw = yield* fs.readFileString(path).pipe(
    Effect.catchIf(
      (error) => error.reason._tag === 'NotFound',
      () => Effect.undefined,
    ),
    Effect.mapError(failed),
  )
  if (raw === undefined) return null
  return yield* Effect.try({try: () => SavedModelsSchema.parse(JSON.parse(raw)), catch: failed})
}, Effect.provide(NodeFileSystem.layer))

export function withSavedModels(
  adapter: HarnessAdapter,
  stateDir: string,
  signal: AbortSignal,
  runtime: EngineRuntime,
) {
  return runtime.runInCurrentUnit(
    savedModels(adapter, stateDir, signal, runtime).pipe(
      Effect.map(({harness, settled}) => ({harness, settled: () => runtime.runInCurrentUnit(settled())})),
    ),
  )
}

const savedModels = Effect.fn('core.sessions.withSavedModels')(function* (
  adapter: HarnessAdapter,
  stateDir: string,
  signal: AbortSignal,
  runtime: EngineRuntime,
): Effect.fn.Return<SavedModelsHarness> {
  if (typeof adapter.models !== 'function') return {harness: adapter, settled: () => Effect.void}
  const path = join(stateDir, `${adapter.id}-models.json`)
  let saved = yield* Effect.result(readSaved(path))
  if (saved._tag === 'Failure')
    yield* Log.warn('The saved model list could not be loaded, querying the harness', {
      path,
      reason: saved.failure.cause instanceof Error ? saved.failure.cause.name : saved.failure.message,
      code: saved.failure.code,
    })
  const cache = yield* Cache.makeWith(
    (_key: string) =>
      Effect.gen(function* () {
        if (signal.aborted) return yield* Effect.fail(engineRuntimeErrors.ENGINE_STOPPED())
        const listed = yield* resolveHarnessModelsEffect(adapter, {signal})
        if (signal.aborted) return yield* Effect.fail(engineRuntimeErrors.ENGINE_STOPPED())
        saved = Result.succeed(listed)
        yield* writePrivateFile(path, JSON.stringify(listed)).pipe(
          Effect.catch((cause) => Log.error('[core] the model list could not be saved', {path, cause})),
        )
        return listed
      }),
    {capacity: 1, timeToLive: (exit) => (Exit.isSuccess(exit) ? Duration.infinity : 0)},
  )
  const refresh = Cache.get(cache, adapter.id)
  const refreshLogged = refresh.pipe(
    Effect.asVoid,
    Effect.catch((cause) =>
      signal.aborted
        ? Effect.void
        : Log.error('[core] the model list could not be refreshed', {
            harness: adapter.id,
            code: cause.code,
            cause: cause.code === harnessErrors.MODELS_NOT_LISTED.code ? (cause.cause ?? cause) : cause,
          }),
    ),
  )
  const lifetime = yield* Scope.make()
  const startRefresh = yield* Semaphore.make(1)
  const refreshing = yield* FiberSet.make<void>().pipe(Scope.provide(lifetime))
  const list = Effect.gen(function* () {
    if (saved._tag === 'Failure' || saved.success === null) return yield* refresh
    const previous = saved.success
    yield* startRefresh.withPermit(
      Effect.gen(function* () {
        if ((yield* FiberSet.size(refreshing)) !== 0 || signal.aborted) return
        yield* FiberSet.add(refreshing, runtime.forkUnit('harness.models-refresh', refreshLogged))
      }).pipe(Effect.uninterruptible),
    )
    return previous
  })
  const login = adapter.queries?.login
  const queries = {
    ...adapter.queries,
    models: list,
    login: login ? (refreshLogin: boolean) => login(refreshLogin, lifetime) : undefined,
  }
  return {
    harness: {...adapter, queries, models: Object.assign(() => runtime.runInCurrentUnit(list), {query: list})},
    settled: () =>
      FiberSet.awaitEmpty(refreshing).pipe(
        Effect.andThen(Cache.getOption(cache, adapter.id)),
        Effect.ignore,
        Effect.ensuring(Scope.close(lifetime, Exit.void)),
      ),
  }
})

export type MakeAppOpts = {
  cfg: ResolvedConcivConfig
  cwd: string
  agentToken?: string
  engineId?: EngineId
  ids: Maker
  onTrusted?: () => void
  devServer?: Bundler.BundlerBridge
  openInEditor: OpenInEditor
  systemPromptFile?: string

  systemPromptText?: string

  harnessEnv?: (sessionId?: SessionId) => NodeJS.ProcessEnv

  allowedOrigins?: string[]

  harness?: HarnessAdapter

  harnesses?: readonly HarnessAdapter[]

  harnessRegistry?: HarnessRegistry

  onShutdown?: () => void

  firstChunkTimeoutMs?: number

  firstStartTimeoutMs?: number

  uiCallWaitMs?: number

  uiAnswerWaitMs?: number

  eventHeartbeatIntervalMs?: number

  stopGraceMs?: number

  widgetPageDir?: string

  boundOrigin?: () => string | undefined

  plugins?: readonly EffectPlugin<Services>[]

  app?: {version?: () => string | undefined}

  home?: string

  configProvider?: ConfigProvider.ConfigProvider

  announce?: (announcement: LoginAnnouncement) => void
  clock?: Layer.Layer<never>
  observability?: EngineObservability
  simulation?: SimulationParts
}

const PathConfig = Config.String('PATH').pipe(Config.withDefault(''))

const readAppEnv = Effect.fn('core.app.readEnv')(function* (homeDir: string | undefined) {
  const home = yield* readConcivHome(homeDir)
  const env = yield* readProcessEnv
  return {
    home,
    path: yield* PathConfig,
    env,
    hub: yield* makeHubInstaller(home, env),
  }
})

const detectedHarnesses = Effect.fn('core.harness.detected')(function* (
  registry: HarnessRegistry,
  path: string,
  cwd: string,
) {
  const adapters = registry.list()
  const found = yield* Effect.forEach(
    adapters,
    (adapter) =>
      onPath(path, adapter.binName, cwd).pipe(
        Effect.tapError((cause) =>
          Log.error('The harness executable could not be checked', {harness: adapter.id, cause}),
        ),
        Effect.result,
      ),
    {concurrency: 'unbounded'},
  )
  return adapters.filter((_adapter, index) => {
    const checked = found[index]
    return checked?._tag === 'Success' && checked.success
  })
})

const availableHarnesses = Effect.fn('core.harness.available')(function* (
  boot: SavedModelsHarness,
  opts: MakeAppOpts,
  registry: HarnessRegistry,
  stateDir: string,
  signal: AbortSignal,
  path: string,
  runtime: EngineRuntime,
) {
  const adapters = (opts.harnesses ?? (opts.harness ? [] : yield* detectedHarnesses(registry, path, opts.cwd))).filter(
    (adapter) => adapter.id !== boot.harness.id,
  )
  const others = yield* Effect.forEach(adapters, (adapter) => savedModels(adapter, stateDir, signal, runtime), {
    concurrency: 'unbounded',
  })
  return [boot, ...others]
})

function sessionPort(rows: RowScope, hooks: Pick<SessionPort, 'onRunStart' | 'onRunEnd' | 'publish'>): SessionPort {
  return {
    row: Effect.fn('core.sessions.readTurnRow')(function* (sessionId: SessionId) {
      const row = yield* rowById(rows, sessionId)
      return row === null
        ? null
        : {
            model: row.model,
            effort: row.effort,
            nativeId: row.harnessSessionId,
            cwd: row.cwd,
            harnessKind: row.harnessKind,
            deletedAt: row.deletedAt,
          }
    }),
    ensure: (sessionId) => ensureRow(rows, sessionId),
    recordNativeId: (sessionId, harnessId, nativeId) =>
      recordNativeId(rows, {sessionId, harnessKind: harnessId, nativeId}),
    recordUsage: (sessionId, usage) => recordSessionUsage(rows, sessionId, usage),
    recordContextTokens: Effect.fn('core.sessions.recordContextTokens')(function* (
      sessionId: SessionId,
      contextTokens: number,
    ) {
      const usage = (yield* rowById(rows, sessionId))?.usage
      if (usage) yield* recordSessionUsage(rows, sessionId, {...usage, contextTokens})
    }),
    recordActivity: (sessionId, title, at) => recordActivity(rows, sessionId, title, at),
    onRunStart: hooks.onRunStart,
    onRunEnd: hooks.onRunEnd,
    publish: hooks.publish,
  }
}

function assertUniqueCapabilityNames(sources: [string, string[]][]): void {
  const owners = new Map<string, string>()
  for (const [source, names] of sources) {
    for (const name of names) {
      assertToolName(name)
      const existing = owners.get(name)
      if (existing !== undefined) {
        throw engineRuntimeErrors.CAPABILITY_NAME_TAKEN({name, existing, source})
      }
      owners.set(name, source)
    }
  }
}

const HealthSchema = z.object({
  ok: z.literal(true),
  harness: z.string(),
  id: z.string(),
})

const PreamblesSchema = z.array(z.object({plugin: z.string(), source: z.string()}).readonly()).readonly()

export type CoreVars = CorsVars & McpVars

function composeRoutes(
  vars: CoreVars & {harnessId: string},
  rpc: ReturnType<typeof makeRpcRouter>,
  deps: {
    engineId: string
    preambles: EnginePreambles
    version: (() => string | undefined) | undefined
    onShutdown?: () => void
    trust: ConnectionTrust
    showPage: ShowPage
    runtime: EngineRuntime & {scope: Scope.Scope}
    tracer: Tracer | undefined
    callContext: (logger: RequestLogger | undefined) => Promise<object>
    events: LogSettings.RpcEvents
    pluginRoutes: ReturnType<typeof makePluginRoutes>['serve']
  },
) {
  const app = new Hono<{Variables: CoreVars; Bindings: ServeBindings}>()
    .onError((error, c) => {
      if (error instanceof HTTPException) return c.json({message: error.message}, error.status)
      deps.runtime.logInUnit(
        'http.request',
        Log.error('[core] unhandled route error', {path: c.req.path, cause: error}),
      )
      return c.json({message: 'internal error'}, 500)
    })
    .use(async (c, next) => {
      c.set('cors', vars.cors)
      c.set('mcp', vars.mcp)
      await next()
    })
    .use(corsMiddleware(deps.version))
  if (deps.tracer !== undefined) app.use('/api/mcp', mcpSpan(deps.tracer, deps.runtime))
  return app
    .get('/health', (c) => c.json(HealthSchema.parse({ok: true, harness: vars.harnessId, id: deps.engineId})))
    .get('/preambles', async (c) => c.json(PreamblesSchema.parse(await deps.preambles())))
    .post('/api/shutdown', (c) => {
      if (!deps.onShutdown) return c.json({message: 'shutdown not supported'}, 404)
      c.env.outgoing.once('close', deps.onShutdown)
      return c.json({ok: true})
    })
    .get(
      RPC_WS_PATH,
      rpcWebsocketRoute(rpc, {
        runtime: deps.runtime,
        upgrade: upgradeWebSocket,
        onError: (message) =>
          deps.runtime.logInUnit('rpc.socket', Log.error('the rpc socket failed', {detail: message})),
        gate: (c) => rpcSocketGate(deps.trust, {connectUrl: c.req.url, show: deps.showPage, runtime: deps.runtime}),
        callContext: deps.callContext,
        events: deps.events,
      }),
    )
    .use(
      `${RPC_PREFIX}/*`,
      rpcFetchMiddleware(rpc, {
        callContext: deps.callContext,
        events: deps.events,
        engineCaller: (c) => deps.trust.isEngine(connectToken(c.req.url)),
      }),
    )
    .get('/plugins/*', deps.pluginRoutes)
    .route('/api/mcp', mcpApp)
}

function printBanner({banner}: LoginAnnouncement): void {
  process.stdout.write(`${banner}\n`)
}

function instrumentRpc(tracer: Tracer | undefined): () => void {
  if (tracer === undefined) return () => undefined
  const instrumentation = new ORPCInstrumentation({propagation: false})
  instrumentation.setTracerProvider({getTracer: () => tracer})
  instrumentation.enable()
  return () => instrumentation.disable()
}

function mcpSpan(tracer: Tracer, runtime: EngineRuntime): MiddlewareHandler {
  return async (c, next) => {
    const attributes =
      c.req.method === 'POST'
        ? await runtime.runInCurrentUnit(
            readMcpBody(c.req.raw).pipe(
              Effect.map(mcpAttributes),
              Effect.catch((failure) =>
                Log.warn('Could not inspect the MCP request for tracing', {code: failure.code}).pipe(
                  Effect.as({'rpc.method': 'unreadable'}),
                ),
              ),
            ),
          )
        : {'rpc.method': 'unknown'}
    return inSpan(tracer, 'Mcp.request', attributes, next, {root: true})
  }
}

function mcpAttributes(body: unknown): Record<string, string> {
  const [call, ...rest] = mcpCalled(body)
  if (call === undefined) return {'rpc.method': 'unknown'}
  if (rest.length > 0) return {'rpc.method': 'batch'}
  if (call.tool === undefined) return {'rpc.method': call.method}
  return {'rpc.method': call.method, 'conciv.tool.name': call.tool}
}

export type AppType = ReturnType<typeof composeRoutes>

export type EngineFetch = GatedFetch<ServeBindings>

export type EnginePreambles = () => Promise<z.infer<typeof PreamblesSchema>>

export type MadeApp = {
  app: AppType
  fetch: EngineFetch
  preambles: EnginePreambles
  agentToken: string
  trustBrowser: TrustedBrowsers['grant']
  chat: ChatContext
  plane: ChatPlane
  endingWork: Effect.Effect<void>
  disposing: Effect.Effect<void>
  endWork: () => Promise<void>
  dispose: () => Promise<void>
  runtime: CoreRuntime
  pluginHost: PluginHost
  home: HomeDatabase
  awaitActivation: () => Promise<void>
  logs: EngineLogs
} & EngineRouterBrand

export type EngineLogs = {
  readonly current: () => EffectiveLogs
  readonly changes: (listener: () => void) => void
  readonly drain: LogSettings.LogDrain
}

function makeServerHarness(harness: HarnessAdapter, cwd: string) {
  const history = harness.history
  const transcriptExists = Effect.fn('core.pty.transcriptExists')(function* (token: HarnessSessionId) {
    if (!history) return false
    const path = yield* transcriptPathWithin(history, cwd, token)
    const fs = yield* FileSystem.FileSystem
    return (
      path !== null &&
      (yield* fs
        .exists(path)
        .pipe(
          Effect.mapError((cause) =>
            engineErrors.TRANSCRIPT_READ_FAILED({step: 'check terminal transcript access', ...causeFrom(cause)}),
          ),
        ))
    )
  }, Effect.provide(NodeFileSystem.layer))
  return {
    id: harness.id,
    ttyCommand: harness.tty?.command,
    transcriptExists: history?.transcriptPath ? transcriptExists : undefined,
  }
}

function publishCreated(born: SessionRecord) {
  const sessionID = SessionSchema.Id.make(born.id)
  return Bus.Service.use((bus) =>
    bus.publish(SessionEvent.Created, born.title === null ? {sessionID} : {sessionID, title: born.title}),
  ).pipe(Effect.asVoid)
}

function publishRunStart(sessionId: SessionId) {
  return Bus.Service.use((bus) =>
    bus.publish(SessionEvent.Execution.Started, {sessionID: SessionSchema.Id.make(sessionId)}),
  ).pipe(Effect.asVoid)
}

function publishRunEnd(sessionId: SessionId, run: RunLifecycle, interrupted: 'user' | 'shutdown') {
  const sessionID = SessionSchema.Id.make(sessionId)
  return Bus.Service.use((bus) => {
    if (run.phase === 'completed') return bus.publish(SessionEvent.Execution.Succeeded, {sessionID})
    if (run.phase === 'failed')
      return bus.publish(SessionEvent.Execution.Failed, {sessionID, error: run.error ?? 'the run failed'})
    if (run.phase === 'aborted')
      return bus.publish(SessionEvent.Execution.Interrupted, {sessionID, reason: interrupted})
    return Effect.void
  }).pipe(Effect.asVoid)
}

export function makeApp(opts: MakeAppOpts): Promise<MadeApp> {
  return runWithProvider(opts.configProvider ?? defaultConfigProvider(), buildApp(opts))
}

export const buildApp = Effect.fn('Engine.makeApp')(function* (opts: MakeAppOpts) {
  const configProvider = yield* ConfigProvider.ConfigProvider
  const rollback = (release: Effect.Effect<unknown>) =>
    Effect.addFinalizer((exit) => (Exit.isFailure(exit) ? release : Effect.void))
  const stateDir = concivStateDir(opts.cfg.stateRoot)
  const engineId = opts.engineId ?? EngineId.create(opts.ids)
  const givenObservability = opts.observability
  const startOwnObservability = Effect.gen(function* () {
    const home = yield* readConcivHome(opts.home)
    return yield* openObservability({
      home,
      fallbackRoots: join(stateDir, 'plugin-host'),
      configProvider,
      engineId,
      logs: savedLogs(opts.cfg.logs, {home, stateDir}),
      logRetention: opts.cfg.logRetention,
    })
  })
  const observability = givenObservability ?? (yield* startOwnObservability)
  if (!givenObservability) yield* rollback(observability.disposeEffect)
  const earlyRuntime = contextUnitRuntime(observability.context)
  const tracer = observability.tracer
  const meter = observability.meter
  const appEnv = yield* readAppEnv(opts.home)
  const engineLife = new AbortController()
  yield* rollback(Effect.sync(() => engineLife.abort(engineRuntimeErrors.ENGINE_STOPPED())))
  const registry = opts.harnessRegistry ?? harnessRegistry(configProvider, unitLog(earlyRuntime))
  const boot = yield* savedModels(
    opts.harness ?? (yield* requireHarness(registry, opts.cfg.harness)),
    stateDir,
    engineLife.signal,
    earlyRuntime,
  )
  const harness = boot.harness
  const agentToken = opts.agentToken ?? randomUUID()
  yield* rollback(boot.settled())
  const browserScope = Scope.makeUnsafe()
  const closeBrowsers = Scope.close(browserScope, Exit.void)
  yield* rollback(closeBrowsers)
  const browsers = yield* watchTrustedBrowsers(stateDir).pipe(
    Scope.provide(browserScope),
    Effect.provide(observability.context),
  )
  const trust = makeConnectionTrust(agentToken, browsers)
  const listings = yield* availableHarnesses(
    boot,
    opts,
    registry,
    stateDir,
    engineLife.signal,
    appEnv.path,
    earlyRuntime,
  )
  const harnesses = listings.map((listing) => listing.harness)
  const endListing = (listing: SavedModelsHarness) =>
    listing.settled().pipe(
      Effect.timeoutOrElse({
        duration: opts.stopGraceMs ?? GROUP_EXIT_TIMEOUT_MS,
        orElse: () =>
          Log.error('[core] the model listing did not end when the engine stopped; closing without it', {
            harness: listing.harness.id,
          }),
      }),
    )
  const endListings = Effect.gen(function* () {
    engineLife.abort(engineRuntimeErrors.ENGINE_STOPPED())
    yield* Effect.forEach(listings, endListing, {concurrency: 'unbounded', discard: true})
  })
  yield* rollback(endListings)
  const homeScope = Scope.makeUnsafe()
  const closeHome = Scope.close(homeScope, Exit.void)
  yield* rollback(closeHome)
  const home = yield* openHomeDatabase(appEnv.home).pipe(
    Scope.provide(homeScope),
    Effect.map((opened): HomeDatabase => ({ok: true, ...opened})),
    Effect.catch((error) =>
      Log.error('conciv: the home could not be opened; stored credentials are unavailable', {
        home: appEnv.home,
        cause: error,
      }).pipe(Effect.as<HomeDatabase>({ok: false, error})),
    ),
    unit('engine.start'),
    Effect.provide(observability.context),
  )

  const dbScope = Scope.makeUnsafe()
  yield* rollback(Scope.close(dbScope, Exit.void))
  const db = yield* openDb(opts.cfg.stateRoot).pipe(
    Scope.provide(dbScope),
    Effect.provide(observability.context),
    Effect.withSpan('Engine.openDatabase'),
  )
  yield* LogStore.Service.use((store) => store.bind(db)).pipe(
    Scope.provide(dbScope),
    unit('engine.start'),
    Effect.provide(observability.context),
  )
  const planeRef: {current: ChatPlane | null} = {current: null}

  const systemPromptText = opts.systemPromptText ?? opts.cfg.systemPrompt

  const settingsScope = Scope.makeUnsafe()
  yield* rollback(Scope.close(settingsScope, Exit.void))
  const settingsContext = yield* Layer.build(
    Settings.layer(Settings.settingsOnDisk({global: appEnv.home, project: stateDir}), opts.ids).pipe(
      Layer.provide(Watcher.layer().pipe(Layer.orDie, Layer.provide(Watcher.nativeLayer))),
      Layer.provide(
        Layer.mergeAll(
          NodeFileSystem.layer,
          NodePath.layer,
          ConfigProvider.layer(configProvider),
          Layer.succeedContext(observability.context),
        ),
      ),
    ),
  ).pipe(Scope.provide(settingsScope), Effect.withSpan('Engine.openSettings'))
  const settings = Context.get(settingsContext, Settings.Service)
  const primitives = makeSessionPrimitives()
  const {stream} = primitives
  const rows: RowScope = {
    db,
    harnessKind: harness.id,
    cwd: opts.cwd,
    publishCreated: (born) => publishCreated(born).pipe(unit('session.create'), Effect.provideContext(pluginContext)),
    ids: opts.ids,
  }
  const harnessFor = Effect.fn('core.sessions.harnessFor')(function* (sessionId: SessionId) {
    const kind = (yield* rowById(rows, sessionId))?.harnessKind
    return harnesses.find((adapter) => adapter.id === kind) ?? harness
  })
  const serverSessions = {
    resumeToken: (sessionId: SessionId) => nativeIdFor(rows, sessionId),
    recordToken: Effect.fn('core.sessions.recordToken')(function* (sessionId: SessionId, token: HarnessSessionId) {
      yield* ensureRow(rows, sessionId)
      yield* recordNativeId(rows, {sessionId, harnessKind: (yield* harnessFor(sessionId)).id, nativeId: token})
    }),
    model: (sessionId: SessionId) => readModel(rows, sessionId),
  }
  const serverHarness = (sessionId: SessionId) =>
    harnessFor(sessionId).pipe(Effect.map((adapter) => makeServerHarness(adapter, opts.cwd)))
  const idleFailed = Effect.fn('core.sessions.idleFailed')(function* (
    sessionId: SessionId,
    runId: string,
    error: unknown,
  ) {
    yield* Log.error('[core] the experimental.idle hook failed', {sessionId, runId, cause: error})
    const message = error instanceof Error ? error.message : String(error)
    yield* plane
      .recordRunError(sessionId, runId, message)
      .pipe(
        Effect.catch((cause) =>
          Log.error('[core] recording the experimental.idle failure failed', {sessionId, runId, cause}),
        ),
      )
    stream.publish(sessionId, idleFailedEvent.create({runId}))
  })
  const onRunStart = (sessionId: SessionId) =>
    publishRunStart(sessionId).pipe(
      Effect.provide(pluginContext),
      Effect.catchCause((cause) => Log.error('[core] publishing the start of a run failed', {sessionId, cause})),
    )
  const inboxWaiting = (sessionId: SessionId) => SessionInbox.has(db, sessionId, 'input')
  const onRunEnd = Effect.fn('core.sessions.onRunEnd')(function* (sessionId: SessionId, run: RunLifecycle) {
    const runId = run.runId
    yield* publishRunEnd(
      sessionId,
      run,
      planeRef.current === null || engineLife.signal.aborted ? 'shutdown' : 'user',
    ).pipe(
      Effect.provide(pluginContext),
      Effect.catchCause((cause) => Log.error('[core] publishing how the run ended failed', {sessionId, runId, cause})),
    )
    if (run.phase !== 'completed') return
    if (!(yield* inboxWaiting(sessionId))) {
      const idled = yield* Effect.exit(
        FiberMap.run(
          idleTriggers,
          sessionId,
          PluginHooks.Service.use((hooks) =>
            hooks.trigger('session', 'experimental.idle', {
              sessionId: SessionSchema.Id.make(sessionId),
              background: [],
            }),
          ).pipe(unit('chat.idle'), Effect.provide(pluginContext)),
          {onlyIfMissing: true},
        ).pipe(Effect.flatMap(Fiber.join)),
      )
      if (Exit.isFailure(idled) && !Cause.hasInterruptsOnly(idled.cause))
        yield* idleFailed(sessionId, runId, Cause.squash(idled.cause))
    }
    const current = planeRef.current
    if (current !== null && (yield* inboxWaiting(sessionId)))
      yield* current
        .settled(sessionId)
        .pipe(
          Effect.andThen(current.wake(sessionId)),
          unit('chat.wake'),
          Effect.provide(pluginContext),
          Effect.forkIn(pluginHost.scope),
        )
  })
  const refusedPage = (error: EvlogError) =>
    error.fix === undefined ? error : new EvlogError({code: error.code, message: `${error.message} ${error.fix}`})
  const assertPanelPage = Effect.gen(function* () {
    const tabs = yield* Tab.Service
    const facts = yield* Tab.Facts
    return yield* Tab.assertPageOpen({tabs, facts})
  })
  const makeToolCtx = (sessionId: SessionId): ConcivToolContext => ({
    askUi: () =>
      assertPanelPage.pipe(
        Effect.provide(pluginContext),
        Effect.mapError(refusedPage),
        Effect.flatMap(() => runtime.forSession(sessionId).asks.ui()),
      ),
    setLogLevel: (input) =>
      Effect.gen(function* () {
        if (exposesPageData(input)) {
          const answer = yield* askForHarness(sessionId, {
            action: 'settings.set',
            resources: ['global'],
            metadata: {namespace: 'conciv', key: 'logLevel', value: input.level},
          }).pipe(Effect.provide(pluginContext))
          if (!answer.allowed) return {refused: answer.message}
        }
        const file = yield* settings.file('global', 'conciv')
        yield* file.set('logLevel', input.level)
        return yield* settings.effectiveLogs(opts.cfg.logs)
      }),
    queryLogs: (input) =>
      Effect.gen(function* () {
        const parsed = yield* parseInput(LogsQueryInput, input)
        const found = yield* LogStore.queryStored(yield* LogStore.Service, yield* LogSettings.Service, parsed)
        return {level: found.level, events: found.events}
      }).pipe(Effect.provide(pluginContext)),
  })

  const inspectable = yield* settings.inspectable
  const logSettings = Context.get(observability.context, LogSettings.Service)
  yield* logSettings.follow(settings.logs(opts.cfg.logs))
  const pluginRoutes = makePluginRoutes(() => plugins, logSettings.rpc)
  const startPlugins = (parent: EffectTracer.Span): PluginRuntime => {
    assertUniqueCapabilityNames([['a conciv assist tool', concivSandboxToolNames()]])
    return makePluginRuntime({
      parent,
      updateRoutes: pluginRoutes.update,
      db,
      cwd: opts.cwd,
      home: appEnv.home,
      homeDatabase: home,
      configProvider,
      clock: opts.clock,
      observability: observability.context,
      engineId,
      ids: opts.ids,
      config: opts.cfg,
      plugins: [...(opts.plugins ?? []), ...(opts.simulation?.plugins ?? [])],
      httpClient: opts.simulation?.httpClient,
      harness,
      bundler: opts.devServer,
      unauthorizedPages: trust.unauthorized.list,
      openInEditor: opts.openInEditor,
      sessions: () => ({chat: chatDeps, runtime, search, pluginContext}),
      inspectable,
    })
  }
  const {plugins, pluginContext} = yield* Effect.useSpan('Engine.buildPluginHost', (parent) =>
    Effect.gen(function* () {
      const host = startPlugins(parent)
      yield* rollback(host.dispose)
      return {plugins: host, pluginContext: yield* host.runtime.contextEffect}
    }),
  )
  const pluginHost: PluginHost = plugins.runtime
  yield* rollback(plugins.closePermissions.pipe(Effect.provide(pluginContext)))
  yield* rollback(plugins.closePlugins.pipe(Effect.provide(pluginContext)))
  yield* rollback(plugins.closeRpc.pipe(Effect.provide(pluginContext)))
  const hubScope = Scope.forkUnsafe(pluginHost.scope, 'sequential')
  yield* FiberHandle.make().pipe(
    Effect.flatMap((hubUpdate) => FiberHandle.run(hubUpdate, appEnv.hub.refresh.pipe(unit('hub.refresh')))),
    Scope.provide(hubScope),
    Effect.provide(pluginContext),
  )
  const logListenersScope = Scope.forkUnsafe(pluginHost.scope, 'sequential')
  const runLogListener = yield* FiberSet.makeRuntime<LogSettings.Interface>().pipe(
    Scope.provide(logListenersScope),
    Effect.provide(observability.context),
  )
  const idleScope = Scope.forkUnsafe(pluginHost.scope, 'sequential')
  const idleTriggers = yield* FiberMap.make<SessionId>().pipe(Scope.provide(idleScope))
  const interruptIdle = Effect.fn('core.sessions.interruptIdle')(function* (sessionId: SessionId, stopped: boolean) {
    const running = yield* FiberMap.has(idleTriggers, sessionId)
    if (running) yield* FiberMap.remove(idleTriggers, sessionId)
    if (running || stopped) yield* FiberMap.run(idleTriggers, sessionId, plane.settled(sessionId))
    return running
  })
  const reportToolCollision = memoize((name: string) =>
    pluginHost.runUnit(
      'tools.list',
      Log.error('[core] a plugin tool is left out: a built-in capability already has that name', {name}),
    ),
  )
  const reportUnavailable = memoize(
    (tool: UnavailableTool) =>
      pluginHost.runUnit(
        'tools.list',
        Log.error('[core] a tool is left out of the tool list', {
          name: tool.name,
          code: tool.error.code,
          cause: tool.error,
        }),
      ),
    {getCacheKey: (tool) => `${tool.name}\u0000${tool.error.code ?? ''}`},
  )
  const withPluginTools = Effect.fn('core.sessions.withPluginTools')(function* (
    sessionId: SessionId,
    capabilities: CodeCapability[],
  ) {
    return toolDomainCapabilities(
      capabilities,
      yield* currentToolDomain(sessionId).pipe(Effect.provide(pluginContext)),
      () => currentToolDomain(sessionId),
      (effect) => Effect.provide(effect, pluginContext),
      reportToolCollision,
    )
  })

  const offeredCapabilities = (sessionId: SessionId): CodeCapability[] =>
    assistCapabilities(concivSandboxTools(makeToolCtx(sessionId)))
  const codeModeCapabilities = (sessionId: SessionId) => withPluginTools(sessionId, offeredCapabilities(sessionId))
  const sessionTools = Effect.fn('core.sessions.tools')(function* (
    sessionId: SessionId,
  ): Effect.fn.Return<ChatTool[], EvlogError> {
    const offered = offeredCapabilities(sessionId)
    const given = yield* withPluginTools(sessionId, offered)
    return yield* Effect.try({
      try: () =>
        differenceBy(given, offered, (capability) => capability.name).map(({name, description}) => ({
          name,
          description,
        })),
      catch: (cause) => catalogError(cause) ?? engineErrors.TOOL_LIST_FAILED(causeFrom(cause)),
    })
  })
  const sessionToolNames = (sessionId: SessionId) =>
    sessionTools(sessionId).pipe(
      Effect.map((tools) => new Set([...tools.map((tool) => tool.name), ...concivSandboxToolNames()])),
    )
  const hub = appEnv.hub
  const driver = yield* scopedIsolateDriver(pluginHost).pipe(Scope.provide(pluginHost.scope))
  const askPermission = Effect.fn('core.sessions.askPermission')(function* (
    sessionId: SessionId,
    ask: HarnessPermissionAsk,
  ): Effect.fn.Return<HarnessPermissionVerdict> {
    const asked = yield* Effect.exit(askForHarness(sessionId, ask).pipe(Effect.provide(pluginContext)))
    if (Exit.isSuccess(asked)) return asked.value
    if (Cause.hasInterruptsOnly(asked.cause))
      return {allowed: false, message: 'The ask ended before the user answered it.'}
    yield* Log.error('The permission ask failed.', {sessionId, cause: asked.cause})
    return {allowed: false, message: 'The engine could not check permission for this action.'}
  })
  const declaredMcpServers = harnessMcpServers().pipe(unit('mcp.servers'), Effect.provide(pluginContext))
  const programsScope = Scope.forkUnsafe(pluginHost.scope, 'sequential')
  const programs = yield* makeCodeModePrograms(
    (sessionID, program) => planeRef.current?.saveProgram(sessionID, program) ?? Effect.void,
    (sessionID, program) => planeRef.current?.storeProgram(sessionID, program) ?? Effect.void,
  ).pipe(Scope.provide(programsScope))
  const codeModeJob: CodeModeJob = (input) =>
    runCodeModeJob(opts.ids, programs, input).pipe(unit('codemode.run'), Effect.provide(pluginContext))
  const codeModeWait: CodeModeWait = (sessionID, ids, caller, emit) =>
    waitSessionJobs(sessionID, ids, WAIT_JOBS_MS, caller, programs, emit).pipe(
      unit('codemode.wait'),
      Effect.provide(pluginContext),
    )
  const plane: ChatPlane = yield* createChatPlane({
    logSettings,
    scope: pluginHost.scope,
    cwd: opts.cwd,
    harnessFor,
    harnessEnv: opts.harnessEnv ?? (() => appEnv.env),
    systemPrompt: {
      systemPromptFile: opts.systemPromptFile,
      systemPromptText,
    },
    store: rows,
    sessions: sessionPort(rows, {
      onRunStart,
      onRunEnd,
      publish: (sessionId, chunk) => stream.publish(sessionId, chunk),
    }),
    toolNames: sessionToolNames,
    capabilities: codeModeCapabilities,
    prompt: plugins.prompt,
    promptHooked: plugins.promptHooked,
    context: plugins.context,
    pluginInstructions: (sessionId, reset, inventory) =>
      pluginInstructions(sessionId, reset, inventory).pipe(unit('session.instructions'), Effect.provide(pluginContext)),
    mcpServers: declaredMcpServers,
    firstOutputTimeoutMs: opts.firstChunkTimeoutMs,
    firstStartTimeoutMs: opts.firstStartTimeoutMs,
    uiCallWaitMs: opts.uiCallWaitMs,
    uiAnswerWaitMs: opts.uiAnswerWaitMs,
    groupExitTimeoutMs: opts.stopGraceMs,
    runtime: pluginHost,
    driver,
    askPermission,
    openPermissions: (sessionId) =>
      Permission.Service.use((permission) => permission.forSession(SessionSchema.Id.make(sessionId))).pipe(
        Effect.map((requests) => new Set<string>(requests.map((request) => request.id))),
        Effect.provide(pluginContext),
      ),
    tracer,
    meter,
    ids: opts.ids,
    codeModeJob,
    codeModeWait,
    livePrograms: () => liveProgramJobs(programs),
    inbox: {
      promote: (sessionId) =>
        Effect.gen(function* () {
          const database = yield* Database.Service
          const bus = yield* Bus.Service
          return yield* SessionInbox.promote(database.db, bus, sessionId, 'input')
        }).pipe(unit('inbox.promote'), Effect.provide(pluginContext)),
    },
  }).pipe(Effect.provide(pluginContext))
  planeRef.current = plane
  yield* rollback(
    plane.endAllRuns().pipe(Effect.catch((cause) => Log.error('The chat plane failed to stop.', {cause}))),
  )
  yield* Effect.acquireRelease(
    followPermissionRows({
      show: (sessionId, chunk) => stream.publish(sessionId, chunk),
      store: (sessionId, chunk) => plane.storeActivity(sessionId, chunk),
    }),
    (unsubscribe) => unsubscribe,
  ).pipe(Effect.provide(pluginContext), Scope.provide(pluginHost.scope))
  const chatDeps: ChatContext = {
    defaultHarness: harness,
    harnesses,
    harnessFor,
    cwd: opts.cwd,
    agentToken,
    db,
    rows,
    plane,
    signal: engineLife.signal,
    runtime: pluginHost,
    tracer,
  }

  const outsideScope = Scope.forkUnsafe(pluginHost.scope, 'sequential')
  const outsideCalls = yield* makeOutsideCalls.pipe(Scope.provide(outsideScope), Effect.provide(pluginContext))
  const runtime = makeCoreRuntime({
    primitives,
    plane,
    interruptIdle,
    cancelCodeModeJobs: (sessionId) => cancelCodeModeJobs(sessionId).pipe(Effect.provide(pluginContext)),
    outsideCalls,
  })

  const admitOutside = Effect.fn('core.permissions.admitOutside')(function* (
    scope: SessionScope,
    {client, browserTabId}: {client: string | null; browserTabId: BrowserTabId | null},
  ) {
    const row = yield* rowById(rows, scope.id)
    const deleted = (row?.deletedAt ?? null) !== null
    if (opts.cfg.hubAccess === 'open' && !deleted) return null
    if (row === null || deleted) return `session "${scope.id}" does not exist`
    const exit = yield* Effect.exit(
      assertOutsideAgent({sessionId: scope.id, client: client ?? UNNAMED_CLIENT, browserTabId}).pipe(
        Effect.provide(pluginContext),
      ),
    )
    return yield* outsideDecision(exit, scope.id, client)
  })
  const searchScope = yield* Scope.fork(pluginHost.scope)
  const closeSearch = Scope.close(searchScope, Exit.void)
  yield* rollback(closeSearch)
  const searchServices = yield* Layer.buildWithScope(
    sessionSearchLayer({db, cwd: chatDeps.cwd, harnesses: chatDeps.harnesses, runtime: pluginHost}),
    searchScope,
  ).pipe(Effect.provide(pluginContext))
  const search = Context.get(searchServices, Search)
  const project = {
    root: opts.cwd,
    instructions: systemPromptText === undefined || systemPromptText === '' ? null : systemPromptText,
  }
  const tabRowDeps: TabRowDeps = {
    chat: chatDeps,
    project,
    unauthorized: trust.unauthorized.list,
    address: devServerAddress(opts.devServer),
  }
  const mcp: McpVars['mcp'] = {
    codeRunner: (sessionId, publish, caller) => plane.codeRunner(sessionId, publish, caller),
    driving: (sessionId) => plane.driving(sessionId),
    catalog: engineCatalog({pluginHost, codeMode: driver !== null, collided: reportToolCollision}).pipe(
      Effect.provide(pluginContext),
    ),
    unavailable: reportUnavailable,
    forSession: (sessionId) => runtime.forSession(sessionId),
    agentSession: (ref) => ensureAgentRow(rows, ref).pipe(Effect.map((row) => row.id)),
    anonymousSession: () => anonymousExternalRow(rows),
    engine: {harnessKind: rows.harnessKind, cwd: rows.cwd},
    tabRows: (only) => readTabRows(tabRowDeps, only).pipe(Effect.provide(pluginContext)),
    tabOpen: (tabId) =>
      Tab.Service.use((tabs) => tabs.list(tabId)).pipe(
        Effect.map((list) => list.tabs.length > 0),
        Effect.provide(pluginContext),
      ),
    sessionExists: (sessionId) =>
      rowById(rows, sessionId).pipe(Effect.map((row) => row !== null && row.deletedAt === null)),
    admitOutside,
    hubRefusal: hub.refusal,
    runtime: pluginHost,
    requestUnit: requestUnits(logSettings),
    ids: opts.ids,
    codeModeJob,
    codeModeWait,
    outsideCalls,
    outsideScope,
    stopping: () => engineLife.signal.aborted,
  }
  const ptys = createPersistentPtys({
    harness: serverHarness,
    mcpServers: declaredMcpServers,
    sessions: serverSessions,
    cwd: opts.cwd,
    stateDir,
    env: appEnv.env,
    ids: opts.ids,
    mcpUrl: () => {
      const origin = opts.boundOrigin?.()
      return origin === undefined ? null : engineMcpUrl(origin, agentToken)
    },
  })
  yield* rollback(Effect.sync(ptys.shutdown))
  const rpcDeps: RpcDeps = {
    ptys,
    code: mcp,
    project,
    pluginHost,
    eventHeartbeatIntervalMs: opts.eventHeartbeatIntervalMs,
    chat: chatDeps,
    search,
    settings,
    tools: sessionTools,
    runtime,
    allowedOrigins: new Set(opts.allowedOrigins),
    admitOutside,
    hub,
    assist: (sessionId) => concivSandboxTools(makeToolCtx(sessionId)),
    auth: makeAuthRouter({
      codes: makeCodeStore({now: Date.now, runtime: pluginHost, announce: opts.announce ?? printBanner}),
      trust,
      browsers,
      now: Date.now,
    }),
  }
  const rpc = makeRpcRouter(rpcDeps)
  const preambles = () =>
    pluginHost.runUnit(
      'bundler.hook',
      Plugin.Service.use((pluginRegistry) => pluginRegistry.preambles()),
    )
  const app = composeRoutes(
    {
      cors: {allowedOrigins: opts.allowedOrigins ?? []},
      harnessId: harness.id,
      mcp,
    },
    rpc,
    {
      engineId,
      preambles,
      version: opts.app?.version,
      onShutdown: opts.onShutdown,
      trust,
      showPage: showPageOn(pluginHost),
      runtime: pluginHost,
      tracer,
      callContext: makeCallContext(pluginHost),
      pluginRoutes: pluginRoutes.serve,
      events: logSettings.rpc,
    },
  )
  const uninstrumentRpc = instrumentRpc(tracer)
  yield* rollback(Effect.sync(uninstrumentRpc))

  if (opts.widgetPageDir) app.route(WIDGET_PAGE_PATH, makeWidgetPageApp(opts.widgetPageDir, pluginHost))

  const workScope = Scope.makeUnsafe('sequential')
  const disposeScope = Scope.makeUnsafe('sequential')
  const onStop = (scope: Scope.Closeable, span: string, step: Effect.Effect<unknown, EvlogError>) =>
    Scope.addFinalizer(
      scope,
      step.pipe(
        Effect.withSpan(span),
        Effect.catch((cause) => Log.error('An engine shutdown step failed.', {span, cause})),
        Effect.asVoid,
      ),
    )
  const closeOnce = (
    scope: Scope.Closeable,
    phase: {span: string; failed: (cause: Cause.Cause<never>) => Effect.Effect<void>},
  ): Effect.Effect<Effect.Effect<void>> =>
    Effect.cached(Scope.close(scope, Exit.void).pipe(Effect.withSpan(phase.span), Effect.catchCause(phase.failed)))
  const stopping = yield* Effect.gen(function* () {
    yield* Scope.addFinalizer(
      workScope,
      plane.endAllRuns().pipe(
        Effect.withSpan('Engine.endWork.endAllRuns'),
        Effect.catch((cause) => Log.error('The engine failed to stop live runs.', {cause})),
      ),
    )
    yield* onStop(
      workScope,
      'Engine.endWork.closePermissions',
      plugins.closePermissions.pipe(Effect.provide(pluginContext)),
    )
    yield* onStop(workScope, 'Engine.endWork.stopOutsideCalls', Scope.close(outsideScope, Exit.void))
    yield* onStop(workScope, 'Engine.endWork.stopPrograms', programs.stop)
    yield* onStop(workScope, 'Engine.endWork.closeIdleTriggers', Scope.close(idleScope, Exit.void))
    yield* onStop(workScope, 'Engine.endWork.endListings', endListings)
    const endingWork = yield* closeOnce(workScope, {
      span: 'Engine.endWork',
      failed: (cause) => Log.error('conciv: ending the engine work failed', {cause}),
    })
    yield* onStop(disposeScope, 'Engine.dispose.uninstrumentRpc', Effect.sync(uninstrumentRpc))
    yield* onStop(disposeScope, 'Engine.dispose.closeHome', closeHome)
    yield* onStop(disposeScope, 'Engine.dispose.closeDatabase', Scope.close(dbScope, Exit.void))
    yield* onStop(disposeScope, 'Engine.dispose.disposePluginHost', plugins.dispose)
    yield* onStop(disposeScope, 'Engine.dispose.closeBrowsers', closeBrowsers)
    yield* onStop(disposeScope, 'Engine.dispose.closeSettings', Scope.close(settingsScope, Exit.void))
    yield* onStop(disposeScope, 'Engine.dispose.disposeSearch', closeSearch)
    yield* onStop(disposeScope, 'Engine.dispose.shutdownPtys', Effect.sync(ptys.shutdown))
    yield* onStop(disposeScope, 'Engine.dispose.stopLogListeners', Scope.close(logListenersScope, Exit.void))
    yield* onStop(disposeScope, 'Engine.dispose.stopHubUpdate', Scope.close(hubScope, Exit.void))
    yield* onStop(disposeScope, 'Engine.dispose.closePlugins', plugins.closePlugins.pipe(Effect.provide(pluginContext)))
    yield* onStop(disposeScope, 'Engine.dispose.closeRpc', plugins.closeRpc.pipe(Effect.provide(pluginContext)))
    yield* Scope.addFinalizer(disposeScope, endingWork)
    const disposing = yield* closeOnce(disposeScope, {
      span: 'Engine.dispose',
      failed: (cause) => Log.error('conciv: disposing the engine failed', {cause}),
    })
    return {endingWork, disposing}
  }).pipe(Effect.provide(observability.context))
  const endWork = (): Promise<void> => earlyRuntime.runUnit('engine.stop', stopping.endingWork)
  const dispose = (): Promise<void> =>
    earlyRuntime.startOutsideUnits(
      stopping.disposing.pipe(
        unit('engine.stop'),
        Effect.ensuring(givenObservability === undefined ? observability.disposeEffect : Effect.void),
      ),
    )

  const releaseExpiredImages = Effect.gen(function* () {
    const cutoff = (yield* Clock.currentTimeMillis) - opts.cfg.historyRetention.totalMs
    const expired = yield* sessionsDeletedBefore(rows, cutoff)
    const released = yield* removeSessionImages(opts.cwd, expired)
    if (expired.length === 0) return
    yield* Log.debug('[sessions] the attached images of the sessions deleted past the retention were removed', {
      retentionMinutes: opts.cfg.historyRetention.totalMinutes,
      cutoff,
      released,
    })
  }).pipe(
    Effect.catchCause((cause) => Log.warn('[sessions] the cleanup of the attached images failed', {cause})),
    Effect.withSpan('core.sessions.imagesCleanup'),
    Effect.provide(NodeFileSystem.layer),
  )

  const fetch = makeEngineGate<ServeBindings>({
    fetch: (request, env) => app.fetch(request, env),
    trusts: trust.trusts,
    allowedOrigins: opts.allowedOrigins ?? [],
    version: opts.app?.version,
    onTrusted: opts.onTrusted,
  })

  yield* Effect.gen(function* () {
    yield* ensureConfiguredRows(rows, opts.cfg)
    yield* recordedSessionIds(rows).pipe(
      Effect.flatMap((recorded) => sweepSessionImages(opts.cwd, recorded)),
      Effect.catch((cause) =>
        Log.warn('conciv: the attached images of sessions this project no longer records were not swept', {cause}),
      ),
      Effect.provide(NodeFileSystem.layer),
    )
    yield* releaseExpiredImages
    yield* forkRetentionCleanup('sessions.images.cleanup', opts.cfg.historyRetention, releaseExpiredImages).pipe(
      Scope.provide(dbScope),
    )
    yield* plugins.supervise
    yield* Log.info('conciv: the engine started', {engineId, harness: harness.id, cwd: opts.cwd})
  }).pipe(unit('engine.start'), Effect.provide(pluginContext))
  return carryEngineRouter(
    {
      app,
      fetch,
      preambles,
      agentToken,
      trustBrowser: browsers.grant,
      chat: chatDeps,
      plane,
      ...stopping,
      endWork,
      dispose,
      runtime,
      pluginHost,
      home,
      awaitActivation: plugins.awaitActivation,
      logs: {
        current: logSettings.read,
        drain: logSettings.drain,
        changes: (listener: () => void) =>
          void runLogListener(
            logSettings.changes.pipe(
              Stream.runForEach(() =>
                Effect.sync(listener).pipe(
                  Effect.catchDefect((error) => Log.error('[core] a log settings listener failed', {cause: error})),
                  unit('logs.listener'),
                ),
              ),
            ),
          ),
      },
    },
    rpc,
  )
}, Effect.scoped)

const ensureConfiguredRows = Effect.fn('Engine.ensureConfiguredRows')(function* (
  rows: RowScope,
  cfg: ResolvedConcivConfig,
) {
  const {sessionId, harnessSessionId} = cfg
  if (harnessSessionId !== undefined) {
    yield* ensureAgentRow(rows, {harnessKind: rows.harnessKind, cwd: rows.cwd, nativeId: harnessSessionId}).pipe(
      Effect.mapError(
        (cause) =>
          catalogError(cause) ??
          engineRuntimeErrors.HARNESS_SESSION_NOT_ENSURED({harnessSessionId, ...causeFrom(cause)}),
      ),
    )
  }
  if (sessionId !== undefined) {
    yield* ensureRow(rows, sessionId).pipe(
      Effect.mapError(
        (cause) => catalogError(cause) ?? engineRuntimeErrors.SESSION_NOT_ENSURED({sessionId, ...causeFrom(cause)}),
      ),
    )
  }
})

const UNNAMED_CLIENT = 'unnamed'

const outsideDecision = Effect.fnUntraced(function* (
  exit: Exit.Exit<void, EvlogError>,
  sessionId: SessionId,
  client: string | null,
) {
  if (Exit.isSuccess(exit)) return null
  if (Cause.hasInterruptsOnly(exit.cause)) return yield* Effect.interrupt
  const cause = Cause.squash(exit.cause)
  if (Permission.isDeclined(cause) || Permission.isRefused(cause))
    return `The user denied ${client ?? 'an outside agent'} access to this session; do not retry unless they ask you to.`
  const failure = catalogError(cause) ?? engineErrors.OUTSIDE_ADMISSION_FAILED(causeFrom(cause))
  yield* Log.error('Outside agent admission failed', {sessionId, cause: failure})
  return yield* Effect.fail(failure)
})
