import {z} from 'zod'
import {randomUUID} from 'node:crypto'
import type {DrainContext, EvlogError} from 'evlog'
import {context, ROOT_CONTEXT} from '@opentelemetry/api'
import type {HomeDatabase} from '../core/database/home.js'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {isAddressInUse, type ServeFetch, serveHono} from '@conciv/serve'
import {type EngineRow, HUB_PROTOCOL, probeEngines, registerEngine, retireEngine} from '@conciv/home'
import {type ConfigProvider, Deferred, Effect, Exit, FileSystem, type Layer, Schedule, Scope, Stream} from 'effect'

import {EngineId} from './lib/engine-id.js'
import {realpathOrSelf} from '@conciv/harness/cwd'
import type {EngineRuntime} from './lib/logging.js'
import type * as Bundler from '@conciv/protocol/schema/bundler'
import {Plugin as PluginRegistry} from '@conciv/backend-app-api'
import {type HarnessAdapter, harnessRegistry} from '@conciv/harness'
import {makeMaker, type Maker} from '@conciv/protocol/schema/identifier'
import type {Plugin, Services} from '@conciv/backend-plugin-api/effect/plugin'
import {buildApp, type EngineLogs, type MadeApp, type MakeAppOpts} from './app.js'

import {makeEditorOpener} from './editor/open.js'
import {savedLogs} from '@conciv/home/log-settings'
import {requireHarness} from './lib/require-harness.js'
import ownPackage from '../../package.json' with {type: 'json'}
import {engineMcpUrl, type LoginAnnouncement} from './engine-login.js'
import {defaultConfigProvider} from './lib/default-config-provider.js'
import {concivStateDir, ensureStateDirectory} from '@conciv/home/state-dir'
import {readConcivHome, readProcessEnv, runWithProvider} from './lib/engine-env.js'
import {type EngineObservability, openObservability} from './runtime/observability.js'
import {type ConcivConfig, resolveConfig, type ResolvedConcivConfig} from './config.js'
import {closeSimulation, openSimulation, type StartSimulation} from './lib/simulation.js'
import {carryEngineRouter, type EngineRouterBrand, readEngineRouter} from './api/rpc/engine-router.js'

import type {SessionId} from '@conciv/types/chat-types'
import type {BrowserGrant, GrantedBrowser} from '@conciv/home/engine-trust'
import {defaultDevEndpointDir, removeDevEndpoint, writeDevEndpoint, writePrivateFile} from './lib/dev-endpoint.js'

import {join} from 'node:path'
import {Log} from '@internal/log'
import {contextUnitRuntime, unit, unitLog} from '@internal/log/server'
import {causeFrom, engineErrors, engineRuntimeErrors} from '@conciv/errors'

const serverStateSchema = z.object({port: z.number().int().min(1).max(65535)})

const readPersistedPort = Effect.fn('core.server.readPersistedPort')(function* (file: string) {
  const fs = yield* FileSystem.FileSystem
  const failed = (cause: unknown) => engineErrors.PORT_READ_FAILED(causeFrom(cause))
  return yield* fs.readFileString(file).pipe(
    Effect.catchIf(
      (error) => error.reason._tag === 'NotFound',
      () => Effect.undefined,
    ),
    Effect.mapError((error) => failed(error.reason.cause ?? error)),
    Effect.flatMap((text) =>
      text === undefined
        ? Effect.undefined
        : Effect.try({
            try: () => serverStateSchema.parse(JSON.parse(text)).port,
            catch: failed,
          }),
    ),
  )
})

const readOptionalText = Effect.fn('core.server.readOptionalText')(function* (file: string) {
  const fs = yield* FileSystem.FileSystem
  return yield* fs.readFileString(file).pipe(
    Effect.catchIf(
      (error) => error.reason._tag === 'NotFound',
      () => Effect.undefined,
    ),
    Effect.mapError((cause) => engineErrors.PORT_READ_FAILED(causeFrom(cause))),
  )
})

const writePersistedPort = Effect.fn('core.server.writePersistedPort')(function* (
  file: string,
  state: {port: number; token: string},
) {
  const previous = yield* readOptionalText(file)
  const written = `${JSON.stringify(state, null, 2)}\n`
  yield* writePrivateFile(file, written)
  return Effect.gen(function* () {
    if ((yield* readOptionalText(file)) !== written) return
    if (previous !== undefined) return yield* writePrivateFile(file, previous)
    const fs = yield* FileSystem.FileSystem
    yield* fs
      .remove(file, {force: true})
      .pipe(Effect.mapError((cause) => engineRuntimeErrors.ENDPOINT_UNAVAILABLE(causeFrom(cause))))
  }).pipe(Effect.provide(NodeFileSystem.layer))
})

type StatePaths = {
  dir: string
  systemPrompt: string
  server: string
}

export function statePaths(stateRoot: string): StatePaths {
  const dir = concivStateDir(stateRoot)
  return {
    dir,
    systemPrompt: join(dir, 'chat-system-prompt.txt'),
    server: join(dir, 'server.json'),
  }
}

export type PortRequest = {exact: number} | {preferred: number}

export type BackendOptions = {
  options: ConcivConfig
  root: string
  devServer?: Bundler.BundlerBridge
  launchEditor: (file: string, line: number, column?: number) => void
  childEnv?: (corePort: number) => NodeJS.ProcessEnv
  port?: PortRequest

  allowedOrigins?: string[]
  accessToken?: string
  onClientRequest?: () => void
  onShutdown?: () => void

  harness?: HarnessAdapter
  plugins?: readonly Plugin<Services>[]
  widgetPageDir?: string
  devEndpointDir?: string
  homeDir?: string
  configProvider?: ConfigProvider.ConfigProvider
  announce?: (announcement: LoginAnnouncement) => void
  logDrain?: (context: DrainContext) => void
  clock?: Layer.Layer<never>

  harnesses?: readonly HarnessAdapter[]
  firstChunkTimeoutMs?: number
  firstStartTimeoutMs?: number
  uiCallWaitMs?: number
  uiAnswerWaitMs?: number
  eventHeartbeatIntervalMs?: number
  stopGraceMs?: number
  app?: {version?: () => string | undefined}
  simulation?: StartSimulation
}

type PluginBundlerHooks = Pick<PluginRegistry.Interface, 'transform' | 'resolveId' | 'load'>

function runBundlerHook<Answer>(
  made: MadeApp,
  run: (plugins: PluginRegistry.Interface) => Effect.Effect<Answer, EvlogError>,
) {
  return made.pluginHost.runUnit('bundler.hook', PluginRegistry.Service.use(run))
}

function watchBundlerChanges(made: MadeApp, listener: () => void) {
  made.pluginHost.forkUnit(
    'bundler.watch',
    Stream.unwrap(PluginRegistry.Service.use((plugins) => Effect.succeed(plugins.bundlerChanges))).pipe(
      Stream.runForEach(() =>
        Effect.sync(listener).pipe(
          Effect.catchDefect((cause) => Log.error('A bundler change listener failed.', {cause})),
          unit('bundler.changed'),
        ),
      ),
      Effect.forkIn(made.pluginHost.scope),
    ),
  )
}

export type Engine = {
  port: number
  agentToken: string
  trustBrowser: (grant: BrowserGrant) => Promise<GrantedBrowser>
  stop: () => Promise<void>
  bundler: {
    [Hook in keyof PluginBundlerHooks]: (
      ...input: Parameters<PluginBundlerHooks[Hook]>
    ) => Promise<Effect.Success<ReturnType<PluginBundlerHooks[Hook]>>>
  } & {changes: (listener: () => void) => void}
  installs: () => Promise<ReadonlyArray<{readonly plugin: string; readonly source: string}>>
  cfg: ResolvedConcivConfig
  logs: EngineLogs
} & EngineRouterBrand

export type {LoginAnnouncement}

type FetchHandler = ServeFetch

const PERSISTED_PORT_ATTEMPTS = 4
const PERSISTED_PORT_RETRY_MS = 300
const AccessTokenSchema = z.uuid().optional()

const serveRequestedPort = Effect.fn('core.server.serveRequestedPort')(function* (
  fetch: FetchHandler,
  input: {request: PortRequest | undefined; file: string},
) {
  const {request, file} = input
  if (request && 'exact' in request) return yield* serveHono({fetch, port: request.exact})
  let port = request?.preferred
  if (!request) {
    const saved = yield* Effect.result(readPersistedPort(file))
    if (saved._tag === 'Failure') {
      const serving = yield* serveHono({fetch, port: 0})
      yield* Log.warn('The saved server port could not be read, using a new port', {
        file,
        port: serving.port,
        reason: saved.failure.cause instanceof Error ? saved.failure.cause.name : saved.failure.message,
      })
      return serving
    }
    port = saved.success
  }
  if (port === undefined) return yield* serveHono({fetch, port: 0})
  const reserved = yield* serveHono({fetch, port}).pipe(
    Effect.retry({
      while: isAddressInUse,
      schedule: Schedule.spaced(PERSISTED_PORT_RETRY_MS),
      times: PERSISTED_PORT_ATTEMPTS - 1,
    }),
    Effect.catchIf(isAddressInUse, () => Effect.undefined),
  )
  if (reserved) return reserved
  const serving = yield* serveHono({fetch, port: 0})
  yield* Log.warn('The requested port is in use, the engine is listening on another port', {
    preferred: port,
    port: serving.port,
    url: `http://127.0.0.1:${serving.port}`,
  })
  return serving
})

function onceNotifier(callback?: () => void): () => void {
  let fired = false
  return () => {
    if (fired || !callback) return
    fired = true
    callback()
  }
}

function registerForOutsideAgents(
  home: HomeDatabase,
  row: EngineRow,
  runtime: EngineRuntime & {scope: Scope.Scope},
): () => void {
  if (!home.ok) {
    runtime.logInUnit(
      'engine.register',
      Log.error('conciv: engine not registered for outside agents', {engineId: row.id, cause: home.error}),
    )
    return () => {}
  }
  try {
    registerEngine(home.db, row)
  } catch (error) {
    runtime.logInUnit(
      'engine.register',
      Log.error('conciv: engine not registered for outside agents', {engineId: row.id, cause: error}),
    )
    return () => {}
  }
  runtime.forkUnit(
    'engine.register',
    probeEngines(home.prepared, {timeoutMs: 300}).pipe(
      Effect.catch((cause) => Log.error('conciv: checking registered engines failed', {cause})),
      Effect.forkIn(runtime.scope),
    ),
  )
  return () => {
    try {
      retireEngine(home.db, row.id, Date.now())
    } catch (error) {
      runtime.logInUnit('engine.stop', Log.error('conciv: engine row not retired', {engineId: row.id, cause: error}))
    }
  }
}

export function createBackend(opts: BackendOptions): Promise<Engine> {
  const configProvider = opts.configProvider ?? defaultConfigProvider()
  return runWithProvider(configProvider, openBackend(opts, configProvider))
}

const openBackend = Effect.fn('Engine.openBackend')(function* (
  opts: BackendOptions,
  configProvider: ConfigProvider.ConfigProvider,
) {
  const parsed = AccessTokenSchema.safeParse(opts.accessToken)
  if (!parsed.success) return yield* Effect.fail(engineRuntimeErrors.ACCESS_TOKEN_INVALID())
  const root = realpathOrSelf(opts.root)
  const cfg = resolveConfig(opts.options, root, configProvider)
  const simulation = cfg.simulate ? opts.simulation : undefined
  const paths = statePaths(cfg.stateRoot)
  yield* ensureStateDirectory(paths.dir).pipe(Effect.provide(NodeFileSystem.layer))

  const systemPrompt = cfg.systemPrompt
  if (systemPrompt) yield* writePrivateFile(paths.systemPrompt, systemPrompt)

  const agentToken = opts.accessToken ?? randomUUID()
  const ids = makeMaker()
  const engineId = EngineId.create(ids)
  const {home, env} = yield* Effect.all({home: readConcivHome(opts.homeDir), env: readProcessEnv})
  const observability = yield* openObservability({
    home,
    fallbackRoots: join(paths.dir, 'plugin-host'),
    configProvider,
    engineId,
    logs: savedLogs(cfg.logs, {home, stateDir: paths.dir}),
    logRetention: cfg.logRetention,
    logDrain: opts.logDrain,
  })
  const earlyRuntime = contextUnitRuntime(observability.context)
  const registry = harnessRegistry(configProvider, unitLog(earlyRuntime))
  return yield* Effect.gen(function* () {
    if (!opts.harness && !simulation) yield* requireHarness(registry, cfg.harness)
    return yield* startEngine({
      opts: {...opts, simulation},
      root,
      cfg,
      configProvider,
      registry,
      paths,
      home,
      env,
      agentToken,
      engineId,
      ids,
      systemPrompt,
      observability,
    })
  }).pipe(
    Effect.withSpan('Engine.start', {attributes: {'conciv.engine.id': engineId, 'conciv.harness.id': cfg.harness}}),
    unit('engine.start'),
    Effect.provide(observability.context),
    Effect.onError(() => observability.disposeEffect),
  )
})

type EngineStart = {
  opts: BackendOptions
  root: string
  cfg: ResolvedConcivConfig
  configProvider: ConfigProvider.ConfigProvider
  registry: ReturnType<typeof harnessRegistry>
  paths: StatePaths
  home: string
  env: NodeJS.ProcessEnv
  agentToken: string
  engineId: EngineId
  ids: Maker
  systemPrompt: string | undefined
  observability: EngineObservability
}

function endpointNotRemoved(endpointDir: string, error: unknown) {
  return Log.error('conciv: failed to remove the dev endpoint file', {endpointDir, cause: error})
}

const rollback = (step: Effect.Effect<unknown, EvlogError>) =>
  Effect.addFinalizer((exit) =>
    Exit.isFailure(exit)
      ? step.pipe(Effect.catch((cause) => Log.error('Engine startup rollback failed.', {cause})))
      : Effect.void,
  )

const listenForApp = Effect.fn('core.server.listenForApp')(function* (
  engine: EngineStart,
  earlyRuntime: EngineRuntime,
) {
  const {opts, paths, agentToken} = engine
  const ready = yield* Deferred.make<MadeApp>()
  const scope = Scope.makeUnsafe()
  const close = Scope.close(scope, Exit.void)
  yield* rollback(close)
  yield* rollback(Deferred.interrupt(ready))
  const {port} = yield* serveRequestedPort(
    (request, fetchEnv) =>
      earlyRuntime
        .runInCurrentUnit(Deferred.await(ready), {signal: request.signal})
        .then((made) => context.with(ROOT_CONTEXT, () => made.fetch(request, fetchEnv))),
    {request: opts.port, file: paths.server},
  ).pipe(Effect.provide(NodeFileSystem.layer), Scope.provide(scope), Effect.withSpan('Engine.listen'))
  const restore = yield* writePersistedPort(paths.server, {port, token: agentToken}).pipe(
    Effect.provide(NodeFileSystem.layer),
  )
  yield* rollback(restore)
  return {port, ready, close}
})

const simulationFor = Effect.fn('core.server.simulation')(function* ({opts, root, configProvider}: EngineStart) {
  const simulation = opts.simulation
    ? yield* Effect.acquireRelease(
        openSimulation(
          opts.simulation,
          {version: ownPackage.version, directory: root, harness: opts.harness, harnesses: opts.harnesses},
          configProvider,
        ),
        (value, exit) =>
          Exit.isFailure(exit)
            ? closeSimulation(value).pipe(Effect.catch((cause) => Log.error('The simulation failed to stop.', {cause})))
            : Effect.void,
      )
    : undefined
  const stopSimulation = simulation ? closeSimulation(simulation) : Effect.void
  return {simulation, stopSimulation}
})

const startEngine = Effect.fn('core.server.startEngine')(function* (engine: EngineStart) {
  const {
    opts,
    root,
    cfg,
    configProvider,
    registry,
    paths,
    home,
    env,
    agentToken,
    engineId,
    ids,
    systemPrompt,
    observability,
  } = engine

  const openInEditor = makeEditorOpener(
    (file, line, column) => opts.launchEditor(file, line, column),
    4000,
    () => Date.now(),
  )
  const earlyRuntime = contextUnitRuntime(observability.context)
  const portRef = {port: 0}
  const harnessEnv = (sessionId?: SessionId): NodeJS.ProcessEnv => {
    const baseEnv = {...(opts.childEnv ? opts.childEnv(portRef.port) : env), CONCIV_TOKEN: agentToken}
    return sessionId ? {...baseEnv, CONCIV_SESSION_ID: sessionId} : baseEnv
  }
  const boundOrigin = (): string | undefined => {
    if (portRef.port === 0) return undefined
    return `http://127.0.0.1:${portRef.port}`
  }

  const {simulation, stopSimulation} = yield* simulationFor(engine)
  const appOpts: MakeAppOpts = {
    home,
    configProvider,
    clock: opts.clock,
    harnessRegistry: registry,
    cfg,
    cwd: root,
    agentToken,
    engineId,
    ids,
    onTrusted: onceNotifier(opts.onClientRequest),
    devServer: opts.devServer,
    openInEditor,
    systemPromptFile: systemPrompt ? paths.systemPrompt : undefined,
    systemPromptText: systemPrompt,
    harness: simulation?.harness ?? opts.harness,
    harnessEnv,
    allowedOrigins: opts.allowedOrigins,
    onShutdown: opts.onShutdown,
    widgetPageDir: opts.widgetPageDir,
    boundOrigin,
    plugins: opts.plugins,
    harnesses: simulation?.harnesses ?? opts.harnesses,
    simulation,
    firstChunkTimeoutMs: opts.firstChunkTimeoutMs,
    firstStartTimeoutMs: opts.firstStartTimeoutMs,
    uiCallWaitMs: opts.uiCallWaitMs,
    uiAnswerWaitMs: opts.uiAnswerWaitMs,
    eventHeartbeatIntervalMs: opts.eventHeartbeatIntervalMs,
    stopGraceMs: opts.stopGraceMs,
    app: opts.app,
    observability,
    announce: opts.announce,
  }
  const {port, ready, close} = yield* listenForApp(engine, earlyRuntime)
  portRef.port = port
  const made = yield* buildApp(appOpts)
  yield* rollback(made.disposing)
  yield* Deferred.succeed(ready, made)
  const {trustBrowser} = made
  const endpointDir = opts.devEndpointDir ?? defaultDevEndpointDir()
  const origin = boundOrigin()
  if (opts.widgetPageDir && origin)
    yield* writeDevEndpoint(endpointDir, {apiBase: origin, token: agentToken, pid: process.pid})
  const clearEndpoint = opts.widgetPageDir
    ? removeDevEndpoint(endpointDir, process.pid).pipe(Effect.catch((cause) => endpointNotRemoved(endpointDir, cause)))
    : Effect.void
  yield* rollback(clearEndpoint)
  const retire = origin
    ? registerForOutsideAgents(
        made.home,
        {
          id: engineId,
          pid: process.pid,
          root,
          apiBase: origin,
          token: agentToken,
          mcpUrl: engineMcpUrl(origin, agentToken),
          hubProtocol: HUB_PROTOCOL,
        },
        made.pluginHost,
      )
    : () => {}
  yield* rollback(Effect.sync(retire))
  yield* made.pluginHost.contextEffect.pipe(
    Effect.flatMap((services) => PluginRegistry.awaitActivation.pipe(Effect.provide(services))),
    Effect.withSpan('Engine.awaitActivation'),
  )
  const stopping = yield* Effect.cached(
    Effect.gen(function* () {
      yield* clearEndpoint
      retire()
      yield* made.endingWork
    }).pipe(
      Effect.ensuring(close),
      Effect.ensuring(made.disposing),
      Effect.exit,
      Effect.flatMap((exit) => stopSimulation.pipe(Effect.andThen(exit))),
      Effect.withSpan('Engine.stop', {attributes: {'conciv.engine.id': engineId}}),
      unit('engine.stop'),
      Effect.provide(observability.context),
      Effect.ensuring(observability.disposeEffect),
      Effect.uninterruptible,
    ),
  )
  return carryEngineRouter(
    {
      port,
      agentToken,
      cfg,
      trustBrowser: (grant: BrowserGrant) => earlyRuntime.runUnit('login.grant', trustBrowser(grant)),
      logs: made.logs,
      bundler: {
        transform: (code: string, id: string) => runBundlerHook(made, (plugins) => plugins.transform(code, id)),
        resolveId: (id: string, importer: string | undefined) =>
          runBundlerHook(made, (plugins) => plugins.resolveId(id, importer)),
        load: (id: string) => runBundlerHook(made, (plugins) => plugins.load(id)),
        changes: (listener: () => void) => watchBundlerChanges(made, listener),
      },
      installs: () => runBundlerHook(made, (plugins) => plugins.installs()),
      stop: () => earlyRuntime.startOutsideUnits(stopping),
    },
    readEngineRouter(made),
  )
}, Effect.scoped)
