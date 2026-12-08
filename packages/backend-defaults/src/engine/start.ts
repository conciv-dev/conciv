import type {DrainContext, EvlogError} from 'evlog'
import type {HomeDatabase} from '../core/database/home.js'
import {randomUUID} from 'node:crypto'
import {serveHono, type ServeFetch} from '@conciv/serve'
import {checkEngines, HUB_PROTOCOL, registerEngine, retireEngine, type EngineRow} from '@conciv/home'
import {type ConfigProvider, Context, Effect, type Layer, Schedule, Stream} from 'effect'
import {z} from 'zod'
import {context, ROOT_CONTEXT} from '@opentelemetry/api'
import type * as Bundler from '@conciv/protocol/schema/bundler'
import {harnessRegistry, type HarnessAdapter} from '@conciv/harness'
import type {Plugin, Services} from '@conciv/backend-plugin-api/effect/plugin'
import {Plugin as PluginRegistry} from '@conciv/backend-app-api'
import type {EngineStaleness} from '@conciv/protocol'
import {makeApp, type EngineLogs, type MadeApp, type MakeAppOpts} from './app.js'
import {EngineId} from './lib/engine-id.js'
import {makeMaker, type Maker} from '@conciv/protocol/schema/identifier'
import type {EngineRuntime} from './lib/logging.js'
import {inSpan, type Tracer} from '../ai.js'
import {startObservability, type EngineObservability} from './runtime/observability.js'
import {engineMcpUrl, type LoginAnnouncement} from './engine-login.js'
import {carryEngineRouter, readEngineRouter, type EngineRouterBrand} from './api/rpc/engine-router.js'
import {makeEditorOpener} from './editor/open.js'
import {resolveConfig, type ConcivConfig, type ResolvedConcivConfig} from './config.js'
import {createConcivStateDir, concivStateDir} from '@conciv/home/state-dir'
import {savedLogs} from '@conciv/home/log-settings'
import {requireHarness} from './lib/require-harness.js'
import type {Simulation, StartSimulation} from './lib/simulation.js'
import ownPackage from '../../package.json' with {type: 'json'}
import {defaultConfigProvider} from './lib/default-config-provider.js'
import {readConcivHome, readProcessEnv, runWithProvider} from './lib/engine-env.js'
import {runInOrder, type ShutdownStep} from './lib/shutdown.js'
import {defaultDevEndpointDir, removeDevEndpoint, writeDevEndpoint, writePrivateFile} from './lib/dev-endpoint.js'
import type {SessionId} from '@conciv/types/chat-types'
import type {BrowserRequester} from '@conciv/home/engine-trust'
import {mkdir, readFile, rm, writeFile} from 'node:fs/promises'
import {dirname, join} from 'node:path'
import {engineRuntimeErrors} from '@conciv/errors'
import {Log} from '@internal/log'
import {contextUnitRuntime, LogSettings, outsideUnit, promiseInUnit, unitLog} from '@internal/log/server'

const serverStateSchema = z.object({port: z.number().int().min(1).max(65535)})

async function readPersistedPort(file: string): Promise<number | undefined> {
  try {
    const parsed = serverStateSchema.safeParse(JSON.parse(await readFile(file, 'utf8')))
    return parsed.success ? parsed.data.port : undefined
  } catch {
    return undefined
  }
}

function hasErrorCode(error: unknown, code: string): boolean {
  return z.object({code: z.literal(code)}).safeParse(error).success
}

async function readOptionalText(file: string): Promise<string | undefined> {
  try {
    return await readFile(file, 'utf8')
  } catch (error) {
    if (hasErrorCode(error, 'ENOENT')) return undefined
    throw error
  }
}

async function writePersistedPort(file: string, state: {port: number; token: string}): Promise<ShutdownStep> {
  const previous = await readOptionalText(file)
  const written = `${JSON.stringify(state, null, 2)}\n`
  await writePrivateFile(file, written)
  return async () => {
    if ((await readOptionalText(file)) !== written) return
    if (previous === undefined) await rm(file, {force: true})
    else await writePrivateFile(file, previous)
  }
}

function isAddressInUse(error: unknown): boolean {
  return hasErrorCode(error, 'EADDRINUSE')
}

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

async function writeText(path: string, text: string): Promise<void> {
  await mkdir(dirname(path), {recursive: true})
  await writeFile(path, text)
}

export type PortRequest = {exact: number} | {preferred: number}

export type BackendOptions = {
  options: ConcivConfig
  root: string
  bridge?: Bundler.BundlerBridge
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
  staleness?: () => EngineStaleness | undefined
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
  made.pluginHost.forkEach(
    'bundler.changed',
    Stream.unwrap(PluginRegistry.Service.use((plugins) => Effect.succeed(plugins.bundlerChanges))),
    () =>
      Effect.try({try: listener, catch: (error) => error}).pipe(
        Effect.catch((error) => Log.error('conciv: a bundler change listener failed', {cause: error})),
      ),
  )
}

export type Engine = {
  port: number
  agentToken: string
  trustBrowser: (requester: BrowserRequester, grantedAt: number) => Promise<string>
  stop: () => Promise<void>
  bundler: {
    [Hook in keyof PluginBundlerHooks]: (
      ...input: Parameters<PluginBundlerHooks[Hook]>
    ) => Promise<Effect.Success<ReturnType<PluginBundlerHooks[Hook]>>>
  } & {changes: (listener: () => void) => void}
  cfg: ResolvedConcivConfig
  logs: EngineLogs
} & EngineRouterBrand

export type {LoginAnnouncement}

type Served = Awaited<ReturnType<typeof serveHono>>
type FetchHandler = ServeFetch

const PERSISTED_PORT_ATTEMPTS = 4
const PERSISTED_PORT_RETRY_MS = 300
const AccessTokenSchema = z.uuid().optional()

function assertAccessToken(accessToken: string | undefined): void {
  const parsed = AccessTokenSchema.safeParse(accessToken)
  if (!parsed.success) throw engineRuntimeErrors.ACCESS_TOKEN_INVALID()
}

function reservePort(fetchHandler: FetchHandler, port: number, runtime: EngineRuntime): Promise<Served | undefined> {
  return runtime.runUnit(
    'engine.start',
    Effect.tryPromise({
      try: () => outsideUnit(() => serveHono({fetch: fetchHandler, port})),
      catch: (error) => error,
    }).pipe(
      Effect.retry({
        while: isAddressInUse,
        schedule: Schedule.spaced(PERSISTED_PORT_RETRY_MS),
        times: PERSISTED_PORT_ATTEMPTS - 1,
      }),
      Effect.catchIf(isAddressInUse, () => Effect.succeed(undefined)),
    ),
  )
}

async function servePersistedPort(
  fetchHandler: FetchHandler,
  stateFile: string,
  runtime: EngineRuntime,
): Promise<Served> {
  const persisted = await readPersistedPort(stateFile)
  const reused = persisted === undefined ? undefined : await reservePort(fetchHandler, persisted, runtime)
  if (reused) return reused
  return outsideUnit(() => serveHono({fetch: fetchHandler, port: 0}))
}

async function servePreferredPort(
  fetchHandler: FetchHandler,
  preferred: number,
  runtime: EngineRuntime,
): Promise<Served> {
  const reserved = await reservePort(fetchHandler, preferred, runtime)
  if (reserved) return reserved
  const serving = await outsideUnit(() => serveHono({fetch: fetchHandler, port: 0}))
  await runtime.runUnit(
    'engine.start',
    Log.warn('conciv: the preferred port is already in use, the engine is listening on another port', {
      preferred,
      port: serving.port,
      url: `http://127.0.0.1:${serving.port}`,
    }),
  )
  return serving
}

function serveRequestedPort(
  fetchHandler: FetchHandler,
  request: PortRequest | undefined,
  stateFile: string,
  runtime: EngineRuntime,
): Promise<Served> {
  if (request === undefined) return servePersistedPort(fetchHandler, stateFile, runtime)
  if ('exact' in request) return outsideUnit(() => serveHono({fetch: fetchHandler, port: request.exact}))
  return servePreferredPort(fetchHandler, request.preferred, runtime)
}

async function servePort(
  fetchHandler: FetchHandler,
  request: PortRequest | undefined,
  state: {file: string; token: string},
  runtime: EngineRuntime,
  tracer: Tracer | undefined,
): Promise<Served & {restoreRecord: ShutdownStep}> {
  const serving = await inSpan(tracer, 'Engine.listen', {}, () =>
    context.with(ROOT_CONTEXT, () => serveRequestedPort(fetchHandler, request, state.file, runtime)),
  )
  try {
    return {...serving, restoreRecord: await writePersistedPort(state.file, {port: serving.port, token: state.token})}
  } catch (error) {
    await cleanupAfterFailedStart([serving.close], runtime)
    throw error
  }
}

function cleanupAfterFailedStart(steps: readonly ShutdownStep[], runtime: EngineRuntime): Promise<void> {
  return runInOrder(steps, 'conciv: stopping the engine failed').catch((failure: unknown) => {
    runtime.logInUnit('engine.start', Log.error('conciv: cleanup after a failed start also failed', {cause: failure}))
  })
}

function onceNotifier(callback?: () => void): () => void {
  let fired = false
  return () => {
    if (fired || !callback) return
    fired = true
    callback()
  }
}

function registerForOutsideAgents(home: HomeDatabase, row: EngineRow, runtime: EngineRuntime): () => void {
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
  checkEngines(home.prepared, {timeoutMs: 300}).catch((error: unknown) =>
    runtime.forkUnit('engine.register', Log.error('conciv: checking registered engines failed', {cause: error})),
  )
  return () => {
    try {
      retireEngine(home.db, row.id, Date.now())
    } catch (error) {
      runtime.logInUnit('engine.stop', Log.error('conciv: engine row not retired', {engineId: row.id, cause: error}))
    }
  }
}

export async function createBackend(opts: BackendOptions): Promise<Engine> {
  assertAccessToken(opts.accessToken)
  const configProvider = opts.configProvider ?? defaultConfigProvider()
  const cfg = resolveConfig(opts.options, opts.root, configProvider)
  const simulation = cfg.simulate ? opts.simulation : undefined
  const paths = statePaths(cfg.stateRoot)
  await createConcivStateDir(paths.dir)

  const systemPrompt = cfg.systemPrompt
  if (systemPrompt) await writeText(paths.systemPrompt, systemPrompt)

  const agentToken = opts.accessToken ?? randomUUID()
  const ids = makeMaker()
  const engineId = EngineId.create(ids)
  const {home, env} = await runWithProvider(
    configProvider,
    Effect.all({home: readConcivHome(opts.homeDir), env: readProcessEnv}),
  )
  const observability = await startObservability({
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
  const starting = (): Promise<Engine> => {
    if (!opts.harness && !simulation) requireHarness(registry, cfg.harness)
    return inSpan(
      observability.tracer,
      'Engine.start',
      {'conciv.engine.id': engineId, 'conciv.harness.id': cfg.harness},
      () =>
        startEngine({
          opts: {...opts, simulation},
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
        }),
    )
  }
  return earlyRuntime.runOwnUnit('engine.start', promiseInUnit(starting)).catch(async (error: unknown) => {
    await observability.dispose()
    throw error
  })
}

type EngineStart = {
  opts: BackendOptions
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

function stopInUnit(runtime: EngineRuntime, tracer: Tracer | undefined, engineId: string, stop: () => Promise<void>) {
  return runtime.runOwnUnit(
    'engine.stop',
    promiseInUnit(() => inSpan(tracer, 'Engine.stop', {'conciv.engine.id': engineId}, stop)),
  )
}

async function startEngine(engine: EngineStart): Promise<Engine> {
  const {
    opts,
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
  const tracer = observability.tracer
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

  const simulation: Simulation | undefined = await opts.simulation?.(
    {version: ownPackage.version, directory: opts.root, harness: opts.harness, harnesses: opts.harnesses},
    configProvider,
    Context.get(observability.context, LogSettings.Service).log,
  )
  const closeSimulation = async (): Promise<void> => simulation?.close()
  const appOpts: MakeAppOpts = {
    home,
    configProvider,
    clock: opts.clock,
    harnessRegistry: registry,
    cfg,
    cwd: opts.root,
    agentToken,
    engineId,
    ids,
    onTrusted: onceNotifier(opts.onClientRequest),
    bridge: opts.bridge,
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
    staleness: opts.staleness,
    app: opts.app,
    observability,
    announce: opts.announce,
  }
  const madeApp = Promise.withResolvers<MadeApp>()
  madeApp.promise.catch(() => {})
  const {port, close, restoreRecord} = await servePort(
    (request, env) => madeApp.promise.then((made) => made.fetch(request, env)),
    opts.port,
    {file: paths.server, token: agentToken},
    earlyRuntime,
    tracer,
  ).catch(async (error: unknown) => {
    await cleanupAfterFailedStart([closeSimulation], earlyRuntime)
    throw error
  })
  portRef.port = port
  const abandonStart = (steps: readonly ShutdownStep[]): Promise<void> =>
    cleanupAfterFailedStart([close, ...steps, restoreRecord, closeSimulation], earlyRuntime)
  const made = await inSpan(tracer, 'Engine.makeApp', {}, () => makeApp(appOpts)).catch(async (error: unknown) => {
    madeApp.reject(error)
    await abandonStart([])
    throw error
  })
  madeApp.resolve(made)
  const {dispose, trustBrowser, awaitActivation} = made
  const endpointDir = opts.devEndpointDir ?? defaultDevEndpointDir()
  const origin = boundOrigin()
  try {
    if (opts.widgetPageDir && origin) {
      await writeDevEndpoint(endpointDir, {apiBase: origin, token: agentToken, pid: process.pid})
    }
  } catch (error) {
    await abandonStart([dispose])
    throw error
  }
  const retire = origin
    ? registerForOutsideAgents(
        made.home,
        {
          id: engineId,
          pid: process.pid,
          root: opts.root,
          apiBase: origin,
          token: agentToken,
          mcpUrl: engineMcpUrl(origin, agentToken),
          hubProtocol: HUB_PROTOCOL,
        },
        made.pluginHost,
      )
    : () => {}
  const clearEndpoint = async (): Promise<void> => {
    if (!opts.widgetPageDir) return
    try {
      await removeDevEndpoint(endpointDir, process.pid)
    } catch (error) {
      await made.pluginHost.runUnit('engine.stop', endpointNotRemoved(endpointDir, error))
    }
  }
  try {
    await inSpan(tracer, 'Engine.awaitActivation', {}, awaitActivation)
  } catch (error) {
    await clearEndpoint()
    retire()
    await abandonStart([dispose])
    throw error
  }
  return carryEngineRouter(
    {
      port,
      agentToken,
      cfg,
      trustBrowser,
      logs: made.logs,
      bundler: {
        transform: (code: string, id: string) => runBundlerHook(made, (plugins) => plugins.transform(code, id)),
        resolveId: (id: string, importer: string | undefined) =>
          runBundlerHook(made, (plugins) => plugins.resolveId(id, importer)),
        load: (id: string) => runBundlerHook(made, (plugins) => plugins.load(id)),
        changes: (listener: () => void) => watchBundlerChanges(made, listener),
      },
      stop: async () => {
        try {
          await stopInUnit(earlyRuntime, tracer, engineId, async () => {
            await clearEndpoint()
            retire()
            await runInOrder([close, dispose, closeSimulation], 'conciv: stopping the engine failed')
          })
        } finally {
          await observability.dispose()
        }
      },
    },
    readEngineRouter(made),
  )
}
