import {randomUUID} from 'node:crypto'
import {closeHomeDatabase, openHomeDatabase, type HomeDatabase} from '../core/database/home.js'
import {access} from 'node:fs/promises'
import {join} from 'node:path'
import {Hono, type MiddlewareHandler} from 'hono'
import {z} from 'zod'
import {LogsQueryInput} from '@conciv/protocol'
import {parseInput} from './runtime/plugin-sessions.js'
import {upgradeWebSocket, type ServeFetch} from '@conciv/serve'
import {HTTPException} from 'hono/http-exception'
import {type HarnessAdapter, resolveHarnessModels} from '@conciv/harness'
import {concivStateDir} from '@conciv/home/state-dir'
import {idleFailedEvent, type RunLifecycle} from '@conciv/types/chat-event-types'
import {RPC_WS_PATH} from '@conciv/types/rpc-types'
import type * as Bundler from '@conciv/protocol/schema/bundler'
import type {
  HarnessPermissionAsk,
  HarnessPermissionVerdict,
  ServerHarness,
  ServerSessions,
  HarnessModel,
} from '@conciv/types/harness-types'
import {assertToolName} from '@conciv/types/tool-call-types'
import type {ResolvedConcivConfig} from './config.js'
import type {EffectiveLogs} from '@conciv/types/config-types'
import {harnessRegistry, type HarnessRegistry, onPath, transcriptPathWithin} from '@conciv/harness'
import {EngineId} from './lib/engine-id.js'
import type {Maker} from '@conciv/protocol/schema/identifier'
import {requireHarness} from './lib/require-harness.js'
import {defaultConfigProvider} from './lib/default-config-provider.js'
import {createSessionSearch} from './sessions/session-search.js'
import {corsMiddleware, type CorsVars} from './lib/cors.js'
import {concivSandboxTools, concivSandboxToolNames, type ConcivToolContext} from '../tools.js'
import {exposesPageData} from '../tools/log-level.js'
import {
  type BrowserTabId,
  type ChatTool,
  type HarnessSessionId,
  type SessionId,
  type SessionRecord,
  HarnessModelSchema,
} from '@conciv/types/chat-types'
import {
  anonymousExternalRow,
  rowById,
  ensureAgentRow,
  ensureRow,
  nativeIdFor,
  recordActivity,
  recordNativeId,
  recordSessionUsage,
  type RowScope,
} from './sessions/session-rows.js'
import {
  assistCapabilities,
  createChatPlane,
  toolDomainCapabilities,
  type ChatPlane,
  type CodeCapability,
  type SessionPort,
  type UnavailableTool,
} from '../index.js'
import {differenceBy, memoize} from 'es-toolkit'
import {
  Cache,
  Duration,
  FileSystem,
  Cause,
  Config,
  ConfigProvider,
  Context,
  Effect,
  Exit,
  Fiber,
  FiberHandle,
  FiberSet,
  FiberMap,
  Layer,
  Option,
  Scope,
  Stream,
} from 'effect'
import {Bus, Database, Permission, PluginHooks, SessionEvent, SessionSchema} from '@conciv/backend-app-api'
import * as Tab from '@conciv/backend-app-api/core/tab'
import {SessionInbox} from '../index.js'
import type {Plugin as EffectPlugin, Services} from '@conciv/backend-plugin-api/effect/plugin'
import {makeCallContext, type ChatContext, type PluginHost, type RpcDeps} from './api/rpc/mount.js'
import {showPageOn, type ShowPage} from '../core/tab/show-page.js'
import {rpcSocketGate} from './socket-gate.js'
import {readModel} from '../db/read-model.js'
import {openDb} from '../db/connection.js'
import * as Settings from './settings/settings-storage.js'
import * as Watcher from '@conciv/backend-app-api/core/filesystem/watcher'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'
import {savedLogs} from '@conciv/home/log-settings'
import mcpApp, {type McpVars} from './api/mcp.js'
import {makeOutsideCalls} from './runtime/outside-calls.js'
import {readTabRows, type TabRowDeps} from './api/tab-rows.js'
import {engineCatalog} from './runtime/tool-catalog.js'
import {makeHubInstaller} from './api/rpc/hub.js'
import {readConcivHome, readProcessEnv, runWithProvider} from './lib/engine-env.js'
import {WIDGET_PAGE_PATH, makeWidgetPageApp} from './api/widget-page.js'
import {makeSessionPrimitives} from './runtime/primitives.js'
import {makeCoreRuntime} from './runtime/core-runtime.js'
import {createPersistentPtys} from './pty/persistent-ptys.js'
import {
  answerPermission,
  askForHarness,
  assertOutsideAgent,
  pluginInstructions,
  currentToolDomain,
} from './runtime/permission-cards.js'
import {followPermissionRows} from './runtime/permission-rows.js'
import {makePluginRuntime, type PluginRuntime} from './runtime/plugin-runtime.js'
import {devServerAddress} from '../core/tab/dev-server.js'
import {startObservability, type EngineObservability} from './runtime/observability.js'
import type {CoreRuntime, SessionScope} from './runtime/scope-types.js'
import {makeRpcRouter} from './api/rpc/router.js'
import {carryEngineRouter, type EngineRouterBrand} from './api/rpc/engine-router.js'
import {RPC_PREFIX, rpcFetchMiddleware, rpcWebsocketRoute} from '@conciv/serve/rpc'
import {GROUP_EXIT_TIMEOUT_MS} from '@conciv/harness/local-sandbox'
import {inSpan, loadIsolateDriver, type Tracer} from '../ai.js'
import {runInOrder, type ShutdownStep} from './lib/shutdown.js'
import {causeFrom, engineErrors, engineRuntimeErrors} from '@conciv/errors'
import {
  connectToken,
  engineMcpUrl,
  makeAuthRouter,
  makeCodeStore,
  makeConnectionTrust,
  makeEngineGate,
  watchTrustedBrowsers,
  type ConnectionTrust,
  type GatedFetch,
  type LoginAnnouncement,
  type TrustedBrowsers,
} from './engine-login.js'
import type {OpenInEditor} from './editor/open.js'
import {writePrivateFile} from './lib/dev-endpoint.js'
import type {EngineRuntime} from './lib/logging.js'
import {ORPCInstrumentation} from '@orpc/opentelemetry'
import {EvlogError, type RequestLogger} from 'evlog'
import {contextUnitRuntime, LogSettings, requestUnits, unit, unitLog} from '@internal/log/server'
import * as LogStore from '../util/observability/log-store.js'
import type {SimulationParts} from './lib/simulation.js'
import {
  cancelCodeModeJobs,
  runCodeModeJob,
  waitSessionJobs,
  makeCodeModePrograms,
  liveProgramJobs,
  WAIT_JOBS_MS,
  type CodeModeJob,
  type CodeModeWait,
} from '../code-mode-job.js'
import {Log} from '@internal/log'

type ServeBindings = Parameters<ServeFetch>[1]

const SavedModelsSchema = z.array(HarnessModelSchema)

type SavedModelsHarness = {harness: HarnessAdapter; settled: () => Effect.Effect<void>}

const readSaved = Effect.fn('core.sessions.readSavedModels')(
  function* (path: string) {
    const fs = yield* FileSystem.FileSystem
    const raw = yield* fs.readFileString(path)
    return yield* Effect.try({try: () => SavedModelsSchema.parse(JSON.parse(raw)), catch: (cause) => cause})
  },
  Effect.provide(NodeFileSystem.layer),
  Effect.catch((cause) => Log.debug('The engine has no usable saved model list', {cause}).pipe(Effect.as(null))),
)

export function withSavedModels(
  adapter: HarnessAdapter,
  stateDir: string,
  signal: AbortSignal,
  runtime: EngineRuntime,
) {
  return runtime.runInCurrentUnit(savedModels(adapter, stateDir, signal, runtime))
}

const savedModels = Effect.fn('core.sessions.withSavedModels')(function* (
  adapter: HarnessAdapter,
  stateDir: string,
  signal: AbortSignal,
  runtime: EngineRuntime,
): Effect.fn.Return<SavedModelsHarness> {
  if (typeof adapter.models !== 'function') return {harness: adapter, settled: () => Effect.void}
  const path = join(stateDir, `${adapter.id}-models.json`)
  let saved = yield* readSaved(path)
  const cache = yield* Cache.makeWith(
    (_key: string) =>
      Effect.gen(function* () {
        if (signal.aborted) return yield* Effect.fail(engineRuntimeErrors.ENGINE_STOPPED())
        const listed = yield* resolveHarnessModels(adapter, {signal})
        if (signal.aborted) return yield* Effect.fail(engineRuntimeErrors.ENGINE_STOPPED())
        saved = listed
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
        : Log.error('[core] the model list could not be refreshed', {harness: adapter.id, cause}),
    ),
  )
  function models(): Promise<HarnessModel[]> {
    if (saved === null) return runtime.runUnit('harness.models-refresh', refresh)
    runtime.forkUnit('harness.models-refresh', refreshLogged)
    return Promise.resolve(saved)
  }
  return {harness: {...adapter, models}, settled: () => Cache.getOption(cache, adapter.id).pipe(Effect.ignore)}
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

const readAppEnv = Effect.fn('core.app.readEnv')(function* (homeDir: string | undefined, runtime: EngineRuntime) {
  const home = yield* readConcivHome(homeDir)
  const env = yield* readProcessEnv
  return {
    home,
    path: yield* PathConfig,
    env,
    hub: yield* makeHubInstaller(home, env, runtime),
  }
})

async function detectedHarnesses(registry: HarnessRegistry, path: string, cwd: string): Promise<HarnessAdapter[]> {
  const adapters = registry.list()
  const found = await Promise.all(adapters.map((adapter) => onPath(path, adapter.binName, cwd)))
  return adapters.filter((adapter, index) => found[index] === true)
}

async function availableHarnesses(
  boot: SavedModelsHarness,
  opts: MakeAppOpts,
  registry: HarnessRegistry,
  stateDir: string,
  signal: AbortSignal,
  path: string,
  runtime: EngineRuntime,
): Promise<SavedModelsHarness[]> {
  const adapters = (opts.harnesses ?? (opts.harness ? [] : await detectedHarnesses(registry, path, opts.cwd))).filter(
    (adapter) => adapter.id !== boot.harness.id,
  )
  const others = await runtime.runInCurrentUnit(
    Effect.forEach(adapters, (adapter) => savedModels(adapter, stateDir, signal, runtime), {
      concurrency: 'unbounded',
    }),
  )
  return [boot, ...others]
}

function sessionPort(rows: RowScope, hooks: Pick<SessionPort, 'onRunStart' | 'onRunEnd' | 'publish'>): SessionPort {
  return {
    row: async (sessionId) => {
      const row = await rows.run(rowById(rows, sessionId))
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
    },
    ensure: (sessionId) => rows.run(ensureRow(rows, sessionId)),
    recordNativeId: (sessionId, harnessId, nativeId) =>
      recordNativeId(rows, {sessionId, harnessKind: harnessId, nativeId}),
    recordUsage: (sessionId, usage) => recordSessionUsage(rows, sessionId, usage),
    recordContextTokens: async (sessionId, contextTokens) => {
      const usage = (await rows.run(rowById(rows, sessionId)))?.usage
      if (usage) await recordSessionUsage(rows, sessionId, {...usage, contextTokens})
    },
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

export type CoreVars = CorsVars & McpVars

function composeRoutes(
  vars: CoreVars & {harnessId: string},
  rpc: ReturnType<typeof makeRpcRouter>,
  deps: {
    engineId: string
    version: (() => string | undefined) | undefined
    onShutdown?: () => void
    trust: ConnectionTrust
    showPage: ShowPage
    runtime: EngineRuntime
    tracer: Tracer | undefined
    callContext: (logger: RequestLogger | undefined) => Promise<object>
    events: LogSettings.RpcEvents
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
  if (deps.tracer !== undefined) app.use('/api/mcp', mcpSpan(deps.tracer))
  return app
    .get('/health', (c) => c.json(HealthSchema.parse({ok: true, harness: vars.harnessId, id: deps.engineId})))
    .post('/api/shutdown', (c) => {
      if (!deps.onShutdown) return c.json({message: 'shutdown not supported'}, 404)
      c.env.outgoing.once('close', deps.onShutdown)
      return c.json({ok: true})
    })
    .get(
      RPC_WS_PATH,
      rpcWebsocketRoute(rpc, {
        upgrade: upgradeWebSocket,
        onError: (message) =>
          deps.runtime.logInUnit('rpc.socket', Log.error('the rpc socket failed', {detail: message})),
        gate: (c) => rpcSocketGate(deps.trust, {connectUrl: c.req.url, show: deps.showPage}),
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

function mcpSpan(tracer: Tracer): MiddlewareHandler {
  return async (c, next) => inSpan(tracer, 'Mcp.request', await mcpAttributes(c.req.raw), next, {root: true})
}

const McpMessageSchema = z
  .object({
    method: z.string().catch('unknown'),
    params: z.object({name: z.string()}).optional().catch(undefined),
  })
  .catch({method: 'unknown'})

async function mcpAttributes(request: Request): Promise<Record<string, string>> {
  const body: unknown = await request
    .clone()
    .json()
    .catch(() => null)
  const {method, params} = McpMessageSchema.parse(body)
  return params === undefined ? {'rpc.method': method} : {'rpc.method': method, 'conciv.tool.name': params.name}
}

export type AppType = ReturnType<typeof composeRoutes>

export type EngineFetch = GatedFetch<ServeBindings>

export type MadeApp = {
  app: AppType
  fetch: EngineFetch
  agentToken: string
  trustBrowser: TrustedBrowsers['grant']
  chat: ChatContext
  plane: ChatPlane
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

function makeServerHarness(harness: HarnessAdapter, cwd: string): ServerHarness {
  const history = harness.history
  const transcriptExists = async (token: HarnessSessionId): Promise<boolean> => {
    if (history === undefined) return false
    const path = await transcriptPathWithin(history, cwd, token)
    return (
      path !== null &&
      (await access(path).then(
        () => true,
        () => false,
      ))
    )
  }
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

export async function makeApp(opts: MakeAppOpts): Promise<MadeApp> {
  const configProvider = opts.configProvider ?? defaultConfigProvider()
  const stateDir = concivStateDir(opts.cfg.stateRoot)
  const engineId = opts.engineId ?? EngineId.create(opts.ids)
  const givenObservability = opts.observability
  const startOwnObservability = async (): Promise<EngineObservability> => {
    const home = await runWithProvider(configProvider, readConcivHome(opts.home))
    return startObservability({
      home,
      fallbackRoots: join(stateDir, 'plugin-host'),
      configProvider,
      engineId,
      logs: savedLogs(opts.cfg.logs, {home, stateDir}),
      logRetention: opts.cfg.logRetention,
    })
  }
  const observability = givenObservability ?? (await startOwnObservability())
  const releaseObservability = (): Promise<void> | undefined =>
    givenObservability === undefined ? observability.dispose() : undefined
  const earlyRuntime = contextUnitRuntime(observability.context)
  const tracer = observability.tracer
  const appEnv = await runWithProvider(configProvider, readAppEnv(opts.home, earlyRuntime)).catch(
    async (error: unknown) => {
      await releaseObservability()
      throw error
    },
  )
  const engineLife = new AbortController()
  const registry = opts.harnessRegistry ?? harnessRegistry(configProvider, unitLog(earlyRuntime))
  const boot = await withSavedModels(
    opts.harness ?? requireHarness(registry, opts.cfg.harness),
    stateDir,
    engineLife.signal,
    earlyRuntime,
  )
  const harness = boot.harness
  const agentToken = opts.agentToken ?? randomUUID()
  const browsers = await watchTrustedBrowsers(stateDir, earlyRuntime).catch(async (error: unknown) => {
    await releaseObservability()
    throw error
  })
  const trust = makeConnectionTrust(agentToken, browsers)
  const listings = await availableHarnesses(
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
          Log.warn('[core] the model listing did not end when the engine stopped; closing without it', {
            harness: listing.harness.id,
          }),
      }),
    )
  const endListings = async (): Promise<void> => {
    engineLife.abort(engineRuntimeErrors.ENGINE_STOPPED())
    await earlyRuntime.runUnit(
      'engine.stop',
      Effect.forEach(listings, endListing, {concurrency: 'unbounded', discard: true}),
    )
  }
  const home = await earlyRuntime.runUnit(
    'engine.start',
    openHomeDatabase(appEnv.home).pipe(
      Effect.map((opened): HomeDatabase => ({ok: true, ...opened})),
      Effect.catch((error) =>
        Log.error('conciv: the home could not be opened; stored credentials are unavailable', {
          home: appEnv.home,
          cause: error,
        }).pipe(Effect.as<HomeDatabase>({ok: false, error})),
      ),
    ),
  )
  const closeHome = () => closeHomeDatabase(home)
  const dbScope = Scope.makeUnsafe()
  const closeDb = () => earlyRuntime.runUnit('engine.stop', Scope.close(dbScope, Exit.void))
  const failedStart =
    (steps: ShutdownStep[]) =>
    async (error: unknown): Promise<never> => {
      await runInOrder(
        [endListings, ...steps, () => browsers.close(), closeDb, closeHome, releaseObservability],
        'conciv: disposing after a failed start failed',
      ).catch((failure: unknown) =>
        earlyRuntime.runUnit('engine.start', Log.error('[core] cleanup after a failed start failed', {cause: failure})),
      )
      throw error
    }
  const db = await inSpan(tracer, 'Engine.openDatabase', {}, () =>
    earlyRuntime.startOutsideUnits(openDb(opts.cfg.stateRoot).pipe(Scope.provide(dbScope))),
  ).catch(failedStart([]))
  await earlyRuntime.runUnit(
    'engine.start',
    LogStore.Service.use((store) => store.bind(db)),
  )
  const planeRef: {current: ChatPlane | null} = {current: null}

  const systemPromptText = opts.systemPromptText ?? opts.cfg.systemPrompt

  const settingsScope = Scope.makeUnsafe()
  const closeSettings = (): Promise<void> => earlyRuntime.runUnit('engine.stop', Scope.close(settingsScope, Exit.void))
  const settingsContext = await inSpan(tracer, 'Engine.openSettings', {}, () =>
    earlyRuntime.startOutsideUnits(
      Layer.build(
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
      ).pipe(Scope.provide(settingsScope)),
    ),
  ).catch(failedStart([]))
  const settings = Context.get(settingsContext, Settings.Service)
  const primitives = makeSessionPrimitives()
  const {stream} = primitives
  const rows: RowScope = {
    db,
    run: (query) => earlyRuntime.runInCurrentUnit(query),
    harnessKind: harness.id,
    cwd: opts.cwd,
    publishCreated: (born) => publishCreated(born).pipe(unit('session.create'), Effect.provideContext(pluginContext)),
    ids: opts.ids,
  }
  const harnessFor = Effect.fn('core.sessions.harnessFor')(function* (sessionId: SessionId) {
    const kind = (yield* rowById(rows, sessionId))?.harnessKind
    return harnesses.find((adapter) => adapter.id === kind) ?? harness
  })
  const serverSessions: ServerSessions = {
    resumeToken: (sessionId) => nativeIdFor(rows, sessionId),
    recordToken: async (sessionId, token) => {
      await rows.run(ensureRow(rows, sessionId))
      await recordNativeId(rows, {sessionId, harnessKind: (await rows.run(harnessFor(sessionId))).id, nativeId: token})
    },
    model: async (sessionId) => readModel(rows, sessionId),
  }
  const serverHarness = async (sessionId: SessionId): Promise<ServerHarness> =>
    makeServerHarness(await rows.run(harnessFor(sessionId)), opts.cwd)

  const idleFailed = async (sessionId: SessionId, runId: string, error: unknown): Promise<void> => {
    await pluginHost.runUnit(
      'chat.idle',
      Log.error('[core] the experimental.idle hook failed', {sessionId, runId, cause: error}),
    )
    const message = error instanceof Error ? error.message : String(error)
    await plane
      .recordRunError(sessionId, runId, message)
      .catch((recordError: unknown) =>
        pluginHost.runUnit(
          'chat.idle',
          Log.error('[core] recording the experimental.idle failure failed', {sessionId, runId, cause: recordError}),
        ),
      )
    stream.publish(sessionId, idleFailedEvent.create({runId}))
  }
  const onRunStart = async (sessionId: SessionId): Promise<void> => {
    await pluginHost
      .runUnit('chat.turn', publishRunStart(sessionId))
      .catch((error: unknown) =>
        pluginHost.runUnit(
          'chat.turn',
          Log.error('[core] publishing the start of a run failed', {sessionId, cause: error}),
        ),
      )
  }
  const onRunEnd = async (sessionId: SessionId, run: RunLifecycle): Promise<void> => {
    await pluginHost
      .runUnit(
        'chat.turn',
        publishRunEnd(sessionId, run, planeRef.current === null || engineLife.signal.aborted ? 'shutdown' : 'user'),
      )
      .catch((error: unknown) =>
        pluginHost.runUnit(
          'chat.turn',
          Log.error('[core] publishing how the run ended failed', {sessionId, runId: run.runId, cause: error}),
        ),
      )
    if (run.phase === 'completed') await idleOrWake(sessionId, run.runId)
  }
  const runIdle = async (sessionId: SessionId, runId: string): Promise<void> => {
    const idled = await pluginHost
      .runUnitExit(
        'chat.idle',
        FiberMap.run(
          idleTriggers,
          sessionId,
          PluginHooks.Service.use((hooks) =>
            hooks.trigger('session', 'experimental.idle', {
              sessionId: SessionSchema.Id.make(sessionId),
              background: [],
            }),
          ).pipe(unit('chat.idle')),
          {onlyIfMissing: true},
        ).pipe(Effect.flatMap(Fiber.join)),
      )
      .catch((error: unknown) => Exit.die(error))
    if (Exit.isFailure(idled) && !Cause.hasInterruptsOnly(idled.cause))
      await idleFailed(sessionId, runId, Cause.squash(idled.cause))
  }
  const idleOrWake = async (sessionId: SessionId, runId: string): Promise<void> => {
    if (!(await inboxWaiting(sessionId))) await runIdle(sessionId, runId)
    if (await inboxWaiting(sessionId)) wakeAfterRun(sessionId)
  }
  const inboxWaiting = (sessionId: SessionId): Promise<boolean> =>
    pluginHost
      .runInCurrentUnit(Database.Service.use((database) => SessionInbox.has(database.db, sessionId, 'input')))
      .catch(async (error: unknown) => {
        await pluginHost.runUnit(
          'chat.turn',
          Log.error('[core] the session inbox could not be read', {sessionId, cause: error}),
        )
        return false
      })
  const wakeAfterRun = (sessionId: SessionId): void => {
    const current = planeRef.current
    if (current === null) return
    void current
      .settled(sessionId)
      .then(() => current.wake(sessionId))
      .catch((error: unknown) =>
        pluginHost.forkUnit(
          'chat.wake',
          Log.error('[core] the session inbox could not wake', {sessionId, cause: error}),
        ),
      )
  }
  const sessionModel = (sessionId: SessionId): Promise<string | null> => readModel(rows, sessionId)
  const refusedPage = (error: unknown): unknown =>
    EvlogError.isEvlogError(error) && error.fix !== undefined
      ? new EvlogError({code: error.code, message: `${error.message} ${error.fix}`})
      : error
  const assertPanelPage = Effect.gen(function* () {
    const tabs = yield* Tab.Service
    const facts = yield* Tab.Facts
    return yield* Tab.assertPageOpen({tabs, facts})
  })
  const makeToolCtx = (sessionId: SessionId): ConcivToolContext => ({
    askUi: async () => {
      const page = await pluginHost.runUnitExit('tabs.list', assertPanelPage)
      if (Exit.isFailure(page)) throw refusedPage(Cause.squash(page.cause))
      return runtime.forSession(sessionId).asks.ui()
    },
    setLogLevel: async (input) => {
      if (exposesPageData(input)) {
        const answer = await askPermission(
          sessionId,
          {
            action: 'settings.set',
            resources: ['global'],
            metadata: {namespace: 'conciv', key: 'logLevel', value: input.level},
          },
          engineLife.signal,
        )
        if (!answer.allowed) return {refused: answer.message}
      }
      return await earlyRuntime.runUnit(
        'settings.write',
        settings.file('global', 'conciv').pipe(
          Effect.flatMap((file) => file.set('logLevel', input.level)),
          Effect.andThen(settings.effectiveLogs(opts.cfg.logs)),
        ),
      )
    },
    queryLogs: (input) =>
      pluginHost.runUnit(
        'logs.query',
        Effect.gen(function* () {
          const parsed = yield* parseInput(LogsQueryInput, input)
          const found = yield* LogStore.queryStored(yield* LogStore.Service, yield* LogSettings.Service, parsed)
          return {level: found.level, events: found.events}
        }),
      ),
  })

  const inspectable = await earlyRuntime.startOutsideUnits(settings.inspectable).catch(failedStart([closeSettings]))
  const logSettings = Context.get(observability.context, LogSettings.Service)
  await earlyRuntime.startOutsideUnits(logSettings.follow(settings.logs(opts.cfg.logs)))
  const startPlugins = (): PluginRuntime => {
    assertUniqueCapabilityNames([['a conciv assist tool', concivSandboxToolNames()]])
    return makePluginRuntime({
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
      sessions: () => ({chat: chatDeps, runtime, search, pluginHost}),
      inspectable,
    })
  }
  const plugins = await Promise.resolve()
    .then(startPlugins)
    .catch(failedStart([closeSettings]))
  const pluginHost: PluginHost = plugins.runtime
  const startFailed = (steps: ShutdownStep[]) =>
    failedStart([
      plugins.closeRpc,
      plugins.closePlugins,
      plugins.closePermissions,
      ...steps,
      () => pluginHost.dispose(),
      closeSettings,
    ])
  const pluginContext = await inSpan(tracer, 'Engine.buildPluginHost', {}, () => pluginHost.context()).catch(
    startFailed([]),
  )
  const hubScope = Scope.forkUnsafe(pluginHost.scope, 'sequential')
  await pluginHost
    .startOutsideUnits(
      FiberHandle.make().pipe(
        Effect.flatMap((hubUpdate) => FiberHandle.run(hubUpdate, appEnv.hub.refresh.pipe(unit('hub.refresh')))),
        Scope.provide(hubScope),
      ),
    )
    .catch(startFailed([]))
  const logListenersScope = Scope.forkUnsafe(pluginHost.scope, 'sequential')
  const runLogListener = await earlyRuntime
    .startOutsideUnits(FiberSet.makeRuntime<LogSettings.Interface>().pipe(Scope.provide(logListenersScope)))
    .catch(startFailed([]))
  const idleScope = Scope.forkUnsafe(pluginHost.scope, 'sequential')
  const idleTriggers = await pluginHost
    .startOutsideUnits(FiberMap.make<SessionId>().pipe(Scope.provide(idleScope)))
    .catch(startFailed([]))
  const interruptIdle = (sessionId: SessionId, stopped: boolean): Promise<boolean> =>
    pluginHost.runUnit(
      'chat.idle',
      FiberMap.has(idleTriggers, sessionId).pipe(
        Effect.tap((running) => (running ? FiberMap.remove(idleTriggers, sessionId) : Effect.void)),
        Effect.tap((running) =>
          running || stopped
            ? FiberMap.run(
                idleTriggers,
                sessionId,
                Effect.tryPromise({
                  try: () => plane.settled(sessionId),
                  catch: (cause: unknown) =>
                    EvlogError.isEvlogError(cause) && cause.code
                      ? cause
                      : engineErrors.SESSION_SETTLE_FAILED({step: 'settle the session', ...causeFrom(cause)}),
                }),
              )
            : Effect.void,
        ),
      ),
    )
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
  const withPluginTools = async (sessionId: SessionId, capabilities: CodeCapability[]): Promise<CodeCapability[]> =>
    toolDomainCapabilities(
      capabilities,
      await pluginHost.runUnit('tools.list', currentToolDomain(sessionId)),
      () => currentToolDomain(sessionId),
      (effect, signal) => pluginHost.runUnitExit('tool.call', effect, {signal}),
      reportToolCollision,
    )

  const offeredCapabilities = (sessionId: SessionId): CodeCapability[] =>
    assistCapabilities(concivSandboxTools(makeToolCtx(sessionId)))
  const codeModeCapabilities = (sessionId: SessionId): Promise<CodeCapability[]> =>
    withPluginTools(sessionId, offeredCapabilities(sessionId))
  const sessionTools = async (sessionId: SessionId): Promise<ChatTool[]> => {
    const offered = offeredCapabilities(sessionId)
    const given = await withPluginTools(sessionId, offered)
    return differenceBy(given, offered, (capability) => capability.name).map(({name, description}) => ({
      name,
      description,
    }))
  }
  const sessionToolNames = async (sessionId: SessionId): Promise<ReadonlySet<string>> =>
    new Set([...(await sessionTools(sessionId)).map((tool) => tool.name), ...concivSandboxToolNames()])

  const hub = appEnv.hub
  const driver = await inSpan(tracer, 'Engine.loadIsolateDriver', {}, async () => loadIsolateDriver(pluginHost))
  const askPermission = async (
    sessionId: SessionId,
    ask: HarnessPermissionAsk,
    signal: AbortSignal,
  ): Promise<HarnessPermissionVerdict> => {
    const asked = await pluginHost.runUnitExit('permission.ask', askForHarness(sessionId, ask), {signal})
    if (Exit.isSuccess(asked)) return asked.value
    if (!Cause.hasInterruptsOnly(asked.cause))
      await pluginHost.runUnit(
        'permission.ask',
        Log.error('[core] the permission ask failed', {sessionId, cause: Cause.squash(asked.cause)}),
      )
    return {allowed: false, message: 'The ask ended before the user answered it.'}
  }
  const programsScope = Scope.forkUnsafe(pluginHost.scope, 'sequential')
  const programs = await pluginHost.startOutsideUnits(
    makeCodeModePrograms(
      async (sessionID, program) => {
        await planeRef.current?.saveProgram(sessionID, program)
      },
      async (sessionID, program) => {
        await planeRef.current?.storeProgram(sessionID, program)
      },
    ).pipe(Scope.provide(programsScope)),
  )
  const codeModeJob: CodeModeJob = (input) =>
    pluginHost.runUnit('codemode.run', runCodeModeJob(opts.ids, programs, input), {signal: input.signal})
  const codeModeWait: CodeModeWait = (sessionID, ids, caller, emit) =>
    pluginHost.runUnit('codemode.wait', waitSessionJobs(sessionID, ids, WAIT_JOBS_MS, caller, programs, emit))
  const plane = await inSpan(tracer, 'Engine.createChatPlane', {}, () =>
    createChatPlane({
      cwd: opts.cwd,
      harnessFor: (sessionId) => rows.run(harnessFor(sessionId)),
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
        pluginHost.runUnit('session.instructions', pluginInstructions(sessionId, reset, inventory)),
      firstOutputTimeoutMs: opts.firstChunkTimeoutMs,
      firstStartTimeoutMs: opts.firstStartTimeoutMs,
      uiCallWaitMs: opts.uiCallWaitMs,
      uiAnswerWaitMs: opts.uiAnswerWaitMs,
      groupExitTimeoutMs: opts.stopGraceMs,
      runtime: pluginHost,
      driver,
      askPermission,
      openPermissions: (sessionId) =>
        pluginHost.runUnit(
          'permission.list',
          Permission.Service.use((permission) => permission.forSession(SessionSchema.Id.make(sessionId))).pipe(
            Effect.map((requests) => new Set<string>(requests.map((request) => request.id))),
          ),
        ),
      tracer,
      ids: opts.ids,
      codeModeJob,
      codeModeWait,
      livePrograms: () => pluginHost.runUnit('codemode.programs', liveProgramJobs(programs)),
      inbox: {
        promote: (sessionId) =>
          pluginHost.runUnit(
            'inbox.promote',
            Effect.gen(function* () {
              const database = yield* Database.Service
              const bus = yield* Bus.Service
              return yield* SessionInbox.promote(database.db, bus, sessionId, 'input')
            }),
          ),
      },
    }),
  ).catch(startFailed([]))
  planeRef.current = plane
  await pluginHost
    .startOutsideUnits(
      followPermissionRows({
        show: (sessionId, chunk) => stream.publish(sessionId, chunk),
        store: (sessionId, chunk) => plane.storeActivity(sessionId, chunk),
      }),
    )
    .catch(startFailed([() => plane.endAllRuns()]))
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
  const outsideCalls = await pluginHost
    .startOutsideUnits(makeOutsideCalls.pipe(Scope.provide(outsideScope)))
    .catch(startFailed([]))
  const runtime = makeCoreRuntime({
    primitives,
    plane,
    model: sessionModel,
    interruptIdle,
    cancelCodeModeJobs: (sessionId) => pluginHost.runUnit('codemode.cancel', cancelCodeModeJobs(sessionId)),
    outsideCalls,
    runtime: pluginHost,
  })

  const admitOutside = async (
    scope: SessionScope,
    {client, browserTabId}: {client: string | null; browserTabId: BrowserTabId | null},
    signal: AbortSignal,
  ): Promise<string | null> => {
    const row = await rows.run(rowById(rows, scope.id))
    const deleted = (row?.deletedAt ?? null) !== null
    if (opts.cfg.hubAccess === 'open' && !deleted) return null
    if (row === null || deleted) return `session "${scope.id}" does not exist`
    const exit = await pluginHost.runUnitExit(
      'mcp.request',
      assertOutsideAgent({sessionId: scope.id, client: client ?? UNNAMED_CLIENT, browserTabId}),
      {
        signal,
      },
    )
    return readOutsideRefusal(exit, client)
  }

  const search = createSessionSearch({
    db,
    cwd: chatDeps.cwd,
    harnesses: chatDeps.harnesses,
    runtime: pluginHost,
    tracer,
  })
  const project = {
    root: opts.cwd,
    instructions: systemPromptText === undefined || systemPromptText === '' ? null : systemPromptText,
  }
  const tabRowDeps: TabRowDeps = {
    chat: chatDeps,
    project,
    pluginHost,
    unauthorized: trust.unauthorized.list,
    address: () => pluginHost.runUnit('tabs.list', devServerAddress(opts.devServer)),
  }
  const mcp: McpVars['mcp'] = {
    codeRunner: (sessionId, publish, caller) => plane.codeRunner(sessionId, publish, caller),
    driving: (sessionId) => plane.driving(sessionId),
    catalog: () => engineCatalog({pluginHost, codeMode: driver !== null, collided: reportToolCollision}),
    unavailable: reportUnavailable,
    forSession: (sessionId) => runtime.forSession(sessionId),
    agentSession: async (ref) => (await rows.run(ensureAgentRow(rows, ref))).id,
    anonymousSession: () => anonymousExternalRow(rows),
    engine: {harnessKind: rows.harnessKind, cwd: rows.cwd},
    tabRows: (only) => readTabRows(tabRowDeps, only),
    tabOpen: (tabId) =>
      pluginHost.runUnit(
        'tabs.list',
        Tab.Service.use((tabs) => tabs.byId(tabId)).pipe(
          Effect.as(true),
          Effect.catch(() => Effect.succeed(false)),
        ),
      ),
    sessionExists: async (sessionId) => {
      const row = await rows.run(rowById(rows, sessionId))
      return row !== null && row.deletedAt === null
    },
    admitOutside,
    hubRefusal: hub.refusal,
    runtime: pluginHost,
    requestUnit: requestUnits(logSettings),
    ids: opts.ids,
    codeModeJob,
    codeModeWait,
    outsideCalls,
    stopping: () => engineLife.signal.aborted,
  }
  const ptys = createPersistentPtys({
    harness: serverHarness,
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
    answerPermission: (sessionId, requestId, reply) =>
      pluginHost.runUnit('permission.answer', answerPermission(sessionId, requestId, reply)),
    auth: makeAuthRouter({
      codes: makeCodeStore({now: Date.now, runtime: pluginHost, announce: opts.announce ?? printBanner}),
      trust,
      browsers,
      now: Date.now,
    }),
  }
  const rpc = makeRpcRouter(rpcDeps)
  const app = composeRoutes(
    {
      cors: {allowedOrigins: opts.allowedOrigins ?? []},
      harnessId: harness.id,
      mcp,
    },
    rpc,
    {
      engineId,
      version: opts.app?.version,
      onShutdown: opts.onShutdown,
      trust,
      showPage: showPageOn(pluginHost),
      runtime: pluginHost,
      tracer,
      callContext: makeCallContext(pluginHost),
      events: logSettings.rpc,
    },
  )
  const uninstrumentRpc = instrumentRpc(tracer)

  if (opts.widgetPageDir) app.route(WIDGET_PAGE_PATH, makeWidgetPageApp(opts.widgetPageDir))

  const workScope = Scope.makeUnsafe('sequential')
  const disposeScope = Scope.makeUnsafe('sequential')
  const closeChild = (scope: Scope.Closeable) => () => pluginHost.runUnit('engine.stop', Scope.close(scope, Exit.void))
  const onStop = (scope: Scope.Closeable, step: {span: string; run: () => unknown}): Effect.Effect<void> =>
    Scope.addFinalizer(
      scope,
      Effect.tryPromise({
        try: async () => {
          await inSpan(tracer, step.span, {}, async () => step.run())
        },
        catch: (cause: unknown) =>
          EvlogError.isEvlogError(cause) && cause.code ? cause : engineErrors.SHUTDOWN_STEP_FAILED(causeFrom(cause)),
      }).pipe(Effect.orDie),
    )
  const closeOnce = (
    scope: Scope.Closeable,
    phase: {span: string; failed: (cause: Cause.Cause<never>) => Effect.Effect<void>},
  ): Effect.Effect<Effect.Effect<void>> =>
    Effect.cached(Scope.close(scope, Exit.void).pipe(Effect.withSpan(phase.span), Effect.catchCause(phase.failed)))
  const stopping = await earlyRuntime.runUnit(
    'engine.start',
    Effect.gen(function* () {
      yield* onStop(workScope, {span: 'Engine.endWork.endAllRuns', run: () => plane.endAllRuns()})
      yield* onStop(workScope, {span: 'Engine.endWork.closePermissions', run: plugins.closePermissions})
      yield* onStop(workScope, {span: 'Engine.endWork.stopOutsideCalls', run: closeChild(outsideScope)})
      yield* onStop(workScope, {
        span: 'Engine.endWork.stopPrograms',
        run: () => pluginHost.runUnit('engine.stop', programs.stop),
      })
      yield* onStop(workScope, {span: 'Engine.endWork.closeIdleTriggers', run: closeChild(idleScope)})
      yield* onStop(workScope, {span: 'Engine.endWork.endListings', run: endListings})
      const endingWork = yield* closeOnce(workScope, {
        span: 'Engine.endWork',
        failed: (cause) => Log.error('conciv: ending the engine work failed', {cause}),
      })
      yield* onStop(disposeScope, {span: 'Engine.dispose.uninstrumentRpc', run: uninstrumentRpc})
      yield* onStop(disposeScope, {span: 'Engine.dispose.closeHome', run: closeHome})
      yield* onStop(disposeScope, {span: 'Engine.dispose.closeDatabase', run: closeDb})
      yield* onStop(disposeScope, {span: 'Engine.dispose.disposePluginHost', run: () => pluginHost.dispose()})
      yield* onStop(disposeScope, {span: 'Engine.dispose.closeBrowsers', run: () => browsers.close()})
      yield* onStop(disposeScope, {span: 'Engine.dispose.closeSettings', run: closeSettings})
      yield* onStop(disposeScope, {span: 'Engine.dispose.disposeSearch', run: search.dispose})
      yield* onStop(disposeScope, {span: 'Engine.dispose.shutdownPtys', run: ptys.shutdown})
      yield* onStop(disposeScope, {span: 'Engine.dispose.stopLogListeners', run: closeChild(logListenersScope)})
      yield* onStop(disposeScope, {span: 'Engine.dispose.stopHubUpdate', run: closeChild(hubScope)})
      yield* onStop(disposeScope, {span: 'Engine.dispose.closePlugins', run: plugins.closePlugins})
      yield* onStop(disposeScope, {span: 'Engine.dispose.closeRpc', run: plugins.closeRpc})
      yield* Scope.addFinalizer(disposeScope, endingWork)
      const disposing = yield* closeOnce(disposeScope, {
        span: 'Engine.dispose',
        failed: (cause) => Log.error('conciv: disposing the engine failed', {cause}),
      })
      return {endingWork, disposing}
    }),
  )
  const endWork = (): Promise<void> => earlyRuntime.runUnit('engine.stop', stopping.endingWork)
  const dispose = (): Promise<void> =>
    earlyRuntime.runUnit('engine.stop', stopping.disposing).finally(releaseObservability)

  const fetch = makeEngineGate<ServeBindings>({
    fetch: (request, env) => app.fetch(request, env),
    trusts: trust.trusts,
    allowedOrigins: opts.allowedOrigins ?? [],
    version: opts.app?.version,
    onTrusted: opts.onTrusted,
  })

  await pluginHost
    .runUnit(
      'engine.start',
      Effect.gen(function* () {
        yield* ensureConfiguredRows(rows, opts.cfg)
        yield* Effect.tryPromise({
          try: () => inSpan(tracer, 'Engine.supervisePlugins', {}, plugins.supervise),
          catch: (error) => error,
        })
        yield* Log.info('conciv: the engine started', {engineId, harness: harness.id, cwd: opts.cwd})
      }),
    )
    .catch(async (error: unknown) => {
      await dispose().catch((failure: unknown) =>
        earlyRuntime.runUnit(
          'engine.start',
          Log.error('[core] disposing after a failed start also failed', {cause: failure}),
        ),
      )
      throw error
    })

  return carryEngineRouter(
    {
      app,
      fetch,
      agentToken,
      trustBrowser: browsers.grant,
      chat: chatDeps,
      plane,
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
}

const ensureConfiguredRows = Effect.fn('Engine.ensureConfiguredRows')(function* (
  rows: RowScope,
  cfg: ResolvedConcivConfig,
) {
  const {sessionId, harnessSessionId} = cfg
  if (harnessSessionId !== undefined) {
    yield* ensureAgentRow(rows, {harnessKind: rows.harnessKind, cwd: rows.cwd, nativeId: harnessSessionId}).pipe(
      Effect.mapError((cause) =>
        engineRuntimeErrors.HARNESS_SESSION_NOT_ENSURED({harnessSessionId, ...causeFrom(cause)}),
      ),
    )
  }
  if (sessionId !== undefined) {
    yield* ensureRow(rows, sessionId).pipe(
      Effect.mapError((cause) => engineRuntimeErrors.SESSION_NOT_ENSURED({sessionId, ...causeFrom(cause)})),
    )
  }
})

const UNNAMED_CLIENT = 'unnamed'

function refusedByUser(cause: Cause.Cause<unknown>): boolean {
  return (
    Cause.hasInterrupts(cause) ||
    Option.isSome(Cause.findErrorOption(cause)) ||
    Permission.isDeclined(Cause.squash(cause))
  )
}

function readOutsideRefusal(exit: Exit.Exit<void, unknown>, client: string | null): string | null {
  if (Exit.isSuccess(exit)) return null
  if (!refusedByUser(exit.cause)) throw Cause.squash(exit.cause)
  return `The user denied ${client ?? 'an outside agent'} access to this session; do not retry unless they ask you to.`
}
