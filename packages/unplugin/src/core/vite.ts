import type {EvlogError} from 'evlog'
import {log} from 'evlog'
import {drainHostLogToEngine, readHostLogs} from './host-log.js'
import {Effect, Exit, Scope} from 'effect'
import {dirname, isAbsolute, join, posix, relative, resolve, sep} from 'node:path'
import {access, readFile, writeFile} from 'node:fs/promises'
import type {Plugin, Rolldown, ViteDevServer} from 'vite'
import {crawlFrameworkPkgs} from 'vitefu'
import {readPackageJSON} from 'pkg-types'
import {concivStateDir, createConcivStateDir} from '@conciv/home/state-dir'
import type {Engine} from '@conciv/backend'
import {browserGrantRequester} from '@conciv/protocol/schema/browser-grant'
import type {ConcivConfig, ConcivSettingsInit} from '@conciv/types/config-types'
import {installConcivBinShim} from './bin-shim.js'
import {htmlTags, makeWidgetInject, type Middleware} from './widget-middleware.js'
import {
  WIDGET_DOCK_ROUTE,
  WIDGET_ROUTE,
  isWidgetModule,
  WIDGET_RESOLVED_IDS,
  loadWidgetModule,
  resolveWidgetModule,
} from './widget-module.js'
import {makeOpenInEditor} from './open-editor.js'
import {makeViteBridge} from '../vite-bridge.js'
import {createShutdownTracker, install as installShutdownDeadline, type ShutdownTracker} from './shutdown-deadline.js'
import type {Builtins} from './boot.js'
import {addSourceToJsx} from '@tanstack/devtools-bundler-core'
import {AnyMap, decodedMap, encodedMappings, originalPositionFor, TraceMap} from '@jridgewell/trace-mapping'
import {causeFrom, unpluginErrors} from '@conciv/errors'

const STAMPED_SOURCES = {include: /\.[jt]sx(?:$|\?)/, exclude: [/\?raw/, /\/dist\//, /\/build\//, /node_modules/]}

const STAMPED_PLACE = /(data-tsd-source=")([^"]*):(\d+):(\d+)(")/gu

const FIRST_COLUMN = 1

const MAP_VERSION = 3

type CombinedMap = {mappings: string; names: string[]; sources: string[]}

type StampedMap = {file: string; mappings: string; names: string[]; sources: string[]; sourcesContent?: string[]}

type ColumnMove = {from: number; delta: number}

type StampRewrite = {code: string; moves: ReadonlyMap<number, readonly ColumnMove[]>}

function placeInSource(traced: TraceMap, line: string, column: string): string | null {
  const found = originalPositionFor(traced, {line: Number(line), column: Number(column) - FIRST_COLUMN})
  return found.line === null || found.column === null ? null : `${found.line}:${found.column + FIRST_COLUMN}`
}

function stampsFromSource(given: string, stamped: string, combined: CombinedMap): StampRewrite {
  const authored = new Set([...given.matchAll(STAMPED_PLACE)].map((match) => match[0]))
  const traced = new AnyMap({version: MAP_VERSION, ...combined})
  const moves = new Map<number, ColumnMove[]>()
  const lines = stamped.split('\n').map((text, index) => {
    let delta = 0
    return text.replace(
      STAMPED_PLACE,
      (whole: string, open: string, file: string, line: string, column: string, close: string, at: number) => {
        const place = authored.has(whole) ? null : placeInSource(traced, line, column)
        if (place === null) return whole
        const rewritten = `${open}${file}:${place}${close}`
        const grew = rewritten.length - whole.length
        delta += grew
        if (grew !== 0) moves.set(index, [...(moves.get(index) ?? []), {from: at + whole.length, delta}])
        return rewritten
      },
    )
  })
  return {code: lines.join('\n'), moves}
}

function movedColumn(moves: readonly ColumnMove[], column: number): number {
  const move = moves.findLast((candidate) => candidate.from <= column)
  return move === undefined ? column : column + move.delta
}

function mapOfRewrite(map: StampedMap, moves: ReadonlyMap<number, readonly ColumnMove[]>): string {
  const decoded = decodedMap(new TraceMap({...map, version: MAP_VERSION}))
  for (const [line, onLine] of moves)
    for (const segment of decoded.mappings[line] ?? []) segment[0] = movedColumn(onLine, segment[0])
  return encodedMappings(new TraceMap(decoded))
}

const SOLID_SINGLETONS = [
  'solid-js',
  'solid-js/web',
  'solid-js/store',
  '@tanstack/solid-router',
  '@ark-ui/solid',
  '@conciv/backend-plugin-api',
]

function readPackageName(id: string): string {
  const segments = id.split('/')
  return id.startsWith('@') ? segments.slice(0, 2).join('/') : (segments[0] ?? id)
}

async function resolvableFrom(id: string, dir: string): Promise<boolean> {
  const found = await access(join(dir, 'node_modules', readPackageName(id), 'package.json')).then(
    () => true,
    () => false,
  )
  if (found) return true
  const parent = dirname(dir)
  if (parent === dir) return false
  return resolvableFrom(id, parent)
}

async function concivSolidConfig(opts: {root?: string; warmupFiles?: readonly string[]} = {}) {
  const root = opts.root
  const resolvable = await Promise.all(
    SOLID_SINGLETONS.map(async (id) => (root === undefined || (await resolvableFrom(id, root)) ? id : null)),
  )
  const singletons = resolvable.filter((id) => id !== null)
  return {
    resolve: {dedupe: singletons},
    optimizeDeps: {
      exclude: singletons,
      include: [],
    },
    server: {forwardConsole: false, warmup: {clientFiles: [...(opts.warmupFiles ?? [])]}},
  }
}

function dropIncludedFromExcludes(
  optimizeDeps: {include?: string[]; exclude?: string[]} | undefined,
  managedIds: readonly string[],
): void {
  if (!optimizeDeps?.exclude?.length) return
  const included = new Set(optimizeDeps.include ?? [])
  const managed = new Set(managedIds)
  optimizeDeps.exclude = optimizeDeps.exclude.filter((id) => !(managed.has(id) && included.has(id)))
}

async function importSolidCompiler(): Promise<Rolldown.RolldownPluginOption> {
  try {
    const {default: solid} = await import('unplugin-solid/rolldown')
    return solid()
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ERR_MODULE_NOT_FOUND')) throw error
    log.warn({
      message:
        "install unplugin-solid so vite pre-bundles the widget's solid dependencies instead of serving them file by file",
      action: 'unplugin',
    })
    return undefined
  }
}

function hasSolidCondition(exports: unknown): boolean {
  if (typeof exports !== 'object' || exports === null) return false
  return Object.entries(exports).some(([condition, target]) => condition === 'solid' || hasSolidCondition(target))
}

function exportsJsx(exports: unknown): boolean {
  if (typeof exports === 'string') return exports.endsWith('.jsx')
  return typeof exports === 'object' && exports !== null && Object.values(exports).some(exportsJsx)
}

async function readPlainJsxPackages(root: string): Promise<string[]> {
  const {optimizeDeps} = await crawlFrameworkPkgs({
    root,
    isBuild: false,
    isFrameworkPkgByJson: (pkgJson) => exportsJsx(pkgJson.exports) && !hasSolidCondition(pkgJson.exports),
  })
  return optimizeDeps.exclude ?? []
}

type SolidOptimizeDeps = {
  extensions?: string[]
  exclude?: string[]
  rolldownOptions?: {plugins: Rolldown.RolldownPluginOption[]}
}

async function readSolidOptimizeDeps(root: string): Promise<SolidOptimizeDeps> {
  const compiler = await importSolidCompiler()
  if (!compiler) return {}
  return {extensions: ['.jsx'], exclude: await readPlainJsxPackages(root), rolldownOptions: {plugins: [compiler]}}
}

const GLOB_SPECIAL = /[\\()[\]{}*?!]/g
const DEFAULT_SCAN_ENTRIES = ['**/*.html', '!**/__tests__/**', '!**/coverage/**']

function escapeGlob(file: string): string {
  return file.split(sep).join(posix.sep).replaceAll(GLOB_SPECIAL, '\\$&')
}

function readImportPath(from: string, file: string): string {
  const path = relative(from, file).split(sep).join(posix.sep)
  return path.startsWith('../') ? path : `./${path}`
}

async function writeScanEntry(root: string, files: readonly string[]): Promise<readonly string[]> {
  const stateDir = concivStateDir(root)
  const path = join(stateDir, 'widget-scan-entry.gen.js')
  const source = files.map((file) => `import ${JSON.stringify(readImportPath(stateDir, file))}\n`).join('')
  try {
    await createConcivStateDir(stateDir)
    await writeFile(path, source, 'utf8')
    return [path]
  } catch (error) {
    log.warn({
      message: "could not write the file, so vite's dependency scan may miss a widget file in an ignored folder",
      action: 'unplugin',
      path,
      cause: error,
    })
    return files
  }
}

async function readInputFiles(input: unknown, root: string): Promise<string[] | undefined> {
  const values = typeof input === 'string' ? [input] : Array.isArray(input) ? input : Object.values(input ?? {})
  const files = values.map((value) =>
    typeof value === 'string' && isAbsolute(value) ? value : join(root, String(value)),
  )
  const found = await Promise.all(
    files.map((file) =>
      access(file).then(
        () => true,
        () => false,
      ),
    ),
  )
  return found.every(Boolean) ? files : undefined
}

type ScanConfig = {
  optimizeDeps?: {entries?: string | string[]}
  input?: unknown
  build?: {rolldownOptions?: {input?: unknown}; rollupOptions?: {input?: unknown}}
}

function readAppInput(config: ScanConfig): unknown {
  const build = config.build ?? {}
  return config.input ?? build.rolldownOptions?.input ?? build.rollupOptions?.input
}

async function addScanEntries(
  config: ScanConfig,
  root: string,
  files: readonly string[],
): Promise<string[] | undefined> {
  if (files.length === 0) return undefined
  const patterns = (await writeScanEntry(root, files)).map(escapeGlob)
  if (config.optimizeDeps?.entries !== undefined) return patterns
  const input = readAppInput(config)
  if (input === undefined) return [...DEFAULT_SCAN_ENTRIES, ...patterns]
  const inputFiles = await readInputFiles(input, root)
  return inputFiles === undefined ? undefined : [...inputFiles.map(escapeGlob), ...patterns]
}

function mountWidget(
  server: ViteDevServer,
  engine: () => Promise<Engine>,
  widgetConfig: ConcivSettingsInit | false | undefined,
): void {
  const inject: Middleware = (req, res, next) => {
    engine().then((running) => makeWidgetInject(engineApiBase(running), widgetConfig)(req, res, next), next)
  }
  server.middlewares.stack.unshift({route: '', handle: inject})
}

function engineApiBase(engine: Engine): string {
  return `http://127.0.0.1:${engine.port}`
}

function devOrigins(server: ViteDevServer): string[] {
  const urls = [...(server.resolvedUrls?.local ?? []), ...(server.resolvedUrls?.network ?? [])]
  return [...new Set(urls.map((u) => safeOrigin(u)).filter((o): o is string => o !== null))]
}
function safeOrigin(url: string): string | null {
  try {
    return new URL(url).origin
  } catch {
    return null
  }
}

async function bootEngine(
  server: ViteDevServer,
  options: ConcivConfig,
  agentPath: string,
  widgetPageDir: string | undefined,
): Promise<Engine> {
  const {start} = await import('@conciv/backend')
  const engine = await start({
    options,
    root: server.config.root,
    port: options.port === undefined ? undefined : {preferred: options.port},
    devServer: await makeViteBridge(server),
    launchEditor: makeOpenInEditor(server.config.root),
    allowedOrigins: devOrigins(server),
    widgetPageDir,
    devEndpointDir: options.devEndpointDir,
    homeDir: options.homeDir,
    childEnv: (corePort) => ({...process.env, PATH: agentPath, CONCIV_PORT: String(corePort)}),
  })
  return drainHostLogToEngine(options, server.config.root, engine)
}

async function readProjectPackages(root: string): Promise<string[]> {
  const path = join(root, 'package.json')
  const found = await access(path).then(
    () => true,
    () => false,
  )
  if (!found) return []
  const manifest = await readPackageJSON(path)
  const groups = [
    manifest.dependencies,
    manifest.devDependencies,
    manifest.peerDependencies,
    manifest.optionalDependencies,
  ]
  return [...new Set(groups.flatMap((group) => Object.keys(group ?? {})))]
}

async function readClaimedPackages(server: ViteDevServer, engine: Engine): Promise<string[]> {
  const packages = await readProjectPackages(server.config.root)
  const claims = await Promise.all(
    packages.map(async (name) => ((await engine.bundler.resolveId(name, undefined)) === null ? [] : [name])),
  )
  return claims.flat()
}

function readServerResolveOptions(server: ViteDevServer) {
  return Object.values(server.environments)
    .filter((environment) => environment.config.consumer === 'server')
    .map((environment) => environment.config.resolve)
}

function readPrebundledPackages(server: ViteDevServer, claimed: readonly string[]): string[] {
  const {exclude = []} = server.environments.client.config.optimizeDeps
  return claimed.filter((name) => !exclude.includes(name))
}

function applyClaimedPackages(server: ViteDevServer, claimed: readonly string[]): void {
  for (const resolveOptions of readServerResolveOptions(server))
    if (resolveOptions.noExternal !== true)
      resolveOptions.noExternal = [...new Set([...[resolveOptions.noExternal].flat(), ...claimed])]
  const optimizeDeps = server.environments.client.config.optimizeDeps
  optimizeDeps.include = [...new Set([...(optimizeDeps.include ?? []), ...readPrebundledPackages(server, claimed)])]
}

function isClaimApplied(server: ViteDevServer, claimed: readonly string[]): boolean {
  const inlined = readServerResolveOptions(server).every(
    ({noExternal}) => noExternal === true || claimed.every((name) => [noExternal].flat().includes(name)),
  )
  const {include = []} = server.environments.client.config.optimizeDeps
  return inlined && readPrebundledPackages(server, claimed).every((name) => include.includes(name))
}

function logClaimFailure(error: unknown): void {
  log.error({message: "could not read the project's packages a plugin claims", action: 'unplugin', error})
}

async function followBundlerChange(server: ViteDevServer, engine: Engine): Promise<void> {
  if (!isClaimApplied(server, await readClaimedPackages(server, engine))) return server.restart()
  for (const environment of Object.values(server.environments)) environment.moduleGraph.invalidateAll()
  server.environments.client.hot.send({type: 'full-reload', path: '*'})
}

type EngineScope = {scope: Scope.Closeable; close: () => Promise<void>}

function invalidateWidgetModules(server: ViteDevServer): void {
  const graph = server.environments.client.moduleGraph
  for (const id of WIDGET_RESOLVED_IDS) {
    const loaded = graph.getModuleById(id)
    if (loaded !== undefined) graph.invalidateModule(loaded)
  }
}

function makeEngineScope(): EngineScope {
  const scope = Scope.makeUnsafe()
  const closed = Effect.runSync(Effect.cached(Scope.close(scope, Exit.void)))
  return {scope, close: () => Effect.runPromise(closed)}
}

function acquireEngine(
  server: ViteDevServer,
  boot: () => Promise<Engine>,
  shutdown: ShutdownTracker,
): Effect.Effect<Engine, EvlogError, Scope.Scope> {
  return Effect.acquireRelease(
    Effect.tryPromise({
      try: async () => {
        const engine = await boot()
        await readClaimedPackages(server, engine).then(
          (claimed) => applyClaimedPackages(server, claimed),
          logClaimFailure,
        )
        engine.bundler.changes(() => void followBundlerChange(server, engine).catch(logClaimFailure))
        engine.logs.changes(() => invalidateWidgetModules(server))
        const deadline = server.config.server.middlewareMode ? () => {} : installShutdownDeadline(shutdown)
        return {engine, deadline}
      },
      catch: (cause) => unpluginErrors.ENGINE_START_FAILED(causeFrom(cause)),
    }),
    ({engine, deadline}) =>
      Effect.acquireUseRelease(
        Effect.sync(() => shutdown.track('conciv engine stopping')),
        () =>
          Effect.tryPromise({
            try: () => engine.stop(),
            catch: (cause) => unpluginErrors.ENGINE_STOP_FAILED(causeFrom(cause)),
          }).pipe(
            Effect.catch((failure) =>
              Effect.sync(() => log.error({message: 'stopping the engine failed', action: 'unplugin', error: failure})),
            ),
          ),
        (settle) =>
          Effect.sync(() => {
            settle()
            deadline()
          }),
      ),
  ).pipe(Effect.map(({engine}) => engine))
}

const EMBED_LATE_DISCOVERED_DEPENDENCIES = [
  '@conciv/solid-diffs > @pierre/diffs > lru_map',
  '@conciv/ui-kit-chat > @chenglou/pretext',
  '@conciv/ui-kit-tap > @tiptap/suggestion',
  '@conciv/ui-kit-terminal > @xterm/xterm',
  '@conciv/ui-kit-terminal > @xterm/addon-fit',
  '@conciv/solid-streamdown > marked',
  '@conciv/solid-streamdown > rehype-harden',
  '@conciv/solid-streamdown > rehype-raw',
  '@conciv/solid-streamdown > rehype-sanitize',
  '@conciv/solid-streamdown > remark-gfm',
  '@conciv/solid-streamdown > remark-parse',
  '@conciv/solid-streamdown > remark-rehype',
  '@conciv/solid-streamdown > remend',
  '@conciv/solid-streamdown > unified',
  '@conciv/solid-diffs > @pierre/diffs',
  '@conciv/solid-diffs > @tanstack/solid-pacer',
  '@conciv/mascot > gsap',
  '@conciv/mascot > gsap/MotionPathPlugin',
].map((chain) => `@conciv/it > @conciv/app > ${chain}`)

const EMBED_SOLID_RUNTIME = ['solid-js', 'solid-js/web', 'solid-js/store']

async function readMountChunk(embedEntry: string): Promise<string[]> {
  try {
    const chunk = /import\(\s*["']\.\/(mount-impl-[\w-]+\.js)["']\s*\)/.exec(await readFile(embedEntry, 'utf8'))?.[1]
    return chunk === undefined ? [] : [join(dirname(embedEntry), chunk)]
  } catch {
    return []
  }
}

const CONCIV_MARK_URI =
  'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2NCA2NCIgZmlsbD0iI0Q3MjYzRCIgcm9sZT0iaW1nIiBhcmlhLWxhYmVsPSJjb25jaXYiPjx0aXRsZT5jb25jaXY8L3RpdGxlPjxwYXRoIGQ9Ik0xNS4xIDE0LjYzSDQ4LjlBNi4zMiA2LjMyIDAgMCAxIDU1LjIyIDIwLjk1VjQzLjY1QTYuMzIgNi4zMiAwIDAgMSA0OC45IDQ5Ljk3SDI3LjM5TDE4IDU4LjE3TDE4IDQ5Ljk3SDE1LjFBNi4zMiA2LjMyIDAgMCAxIDguNzggNDMuNjVWMjAuOTVBNi4zMiA2LjMyIDAgMCAxIDE1LjEgMTQuNjNaTTUuMDY1IDI2LjI5Mkg1LjA2NUEyLjA5IDIuMDkgMCAwIDEgNy4xNTUgMjguMzgyVjM2LjIxOEEyLjA5IDIuMDkgMCAwIDEgNS4wNjUgMzguMzA4SDUuMDY1QTIuMDkgMi4wOSAwIDAgMSAyLjk3NSAzNi4yMThWMjguMzgyQTIuMDkgMi4wOSAwIDAgMSA1LjA2NSAyNi4yOTJaTTU4LjkzNSAyNi4yOTJINTguOTM1QTIuMDkgMi4wOSAwIDAgMSA2MS4wMjUgMjguMzgyVjM2LjIxOEEyLjA5IDIuMDkgMCAwIDEgNTguOTM1IDM4LjMwOEg1OC45MzVBMi4wOSAyLjA5IDAgMCAxIDU2Ljg0NSAzNi4yMThWMjguMzgyQTIuMDkgMi4wOSAwIDAgMSA1OC45MzUgMjYuMjkyWk00MS44MTUgNC45TDQ0LjIwNSA0LjlMNDQuMjA1IDE2LjYzTDQxLjgxNSAxNi42M1pNNDAuMDIgNC45QTIuOTkgMi45OSAwIDEgMSA0NiA0LjlBMi45OSAyLjk5IDAgMSAxIDQwLjAyIDQuOVpNMTguMDYgMjUuMzRMMjQuOTIxIDMyLjMxTDE4LjA2IDM5LjI4TDIwLjk2IDQyLjE4TDMwLjcxOSAzMi4zMUwyMC45NiAyMi40NFpNMzIuNTEgMzguNkwzMi41MSA0Mi4xOEw0NiA0Mi4xOEw0NiAzOC42WiIvPjwvc3ZnPg=='

type DevToolsContext = {
  docks: {
    register: (entry: {
      id: string
      title: string
      icon: string
      type: 'custom-render'
      renderer: {importFrom: string; importName: string}
    }) => void
  }
  rpc: {
    register: (definition: {name: string; type: 'action'; handler: () => Promise<string>}) => void
  }
}

type DevToolsPlugin = Plugin & {
  devtools: {setup: (context: DevToolsContext) => void}
  api: {engine: () => Promise<Engine | undefined>}
}

function widgetSettings(widget: ConcivConfig['widget'], docked: boolean): ConcivSettingsInit | false | undefined {
  if (widget === false || !docked) return widget
  return {...widget, launcher: false, defaultOpen: true, surface: 'dock'}
}

export function makeViteHook(options: ConcivConfig = {}, builtins: Builtins = {}): [DevToolsPlugin, Plugin] {
  const shutdown = createShutdownTracker()
  let engineScope = makeEngineScope()
  let booting: {engine: Effect.Effect<Engine, EvlogError>; server: ViteDevServer} | undefined
  const runningEngine = async (): Promise<Engine | undefined> =>
    booting === undefined ? undefined : Effect.runPromise(booting.engine)
  const engineSettled = async (): Promise<void> => {
    if (booting === undefined) return
    await Effect.runPromise(Effect.exit(booting.engine))
  }

  let managedExcludes: string[] = []
  let widgetFiles: string[] = []
  let projectRoot = process.cwd()
  let docked = false
  let testing = false
  let solidOptimizeDeps: Promise<SolidOptimizeDeps> | undefined
  const serverGate: Plugin = {
    name: 'conciv:server-gate',
    apply: 'serve',
    enforce: 'pre',
    applyToEnvironment: (environment) => environment.config.consumer === 'server',
    async transform() {
      await engineSettled()
      return null
    },
  }
  const concivPlugin: DevToolsPlugin = {
    name: 'conciv',
    apply: 'serve',
    enforce: 'pre',
    api: {engine: runningEngine},
    devtools: {
      setup(context) {
        if (!docked) return
        context.docks.register({
          id: 'conciv',
          title: 'conciv',
          icon: CONCIV_MARK_URI,
          type: 'custom-render',
          renderer: {importFrom: WIDGET_DOCK_ROUTE, importName: 'default'},
        })
        context.rpc.register({
          name: 'conciv:engine-token',
          type: 'action',
          handler: async () => {
            const engine = await runningEngine()
            if (!engine || !booting) throw unpluginErrors.ENGINE_NOT_STARTED()
            const granted = await engine.trustBrowser({
              ...browserGrantRequester({
                label: 'via Vite DevTools',
                origin: devOrigins(booting.server)[0] ?? 'Vite DevTools',
              }),
              grantedAt: Date.now(),
            })
            return granted.token
          },
        })
      },
    },
    async config(userConfig, env) {
      if (env.mode === 'test') return {}
      const embedFiles =
        builtins.embedEntry === undefined ? [] : [builtins.embedEntry, ...(await readMountChunk(builtins.embedEntry))]
      projectRoot = resolve(userConfig.root ?? process.cwd())
      widgetFiles = env.command === 'serve' ? embedFiles : []
      const base = await concivSolidConfig({
        root: projectRoot,
        warmupFiles: embedFiles,
      })
      base.optimizeDeps.exclude.push('@conciv/app')
      managedExcludes = [...base.optimizeDeps.exclude]
      return {
        ...base,
        optimizeDeps: {
          ...base.optimizeDeps,
          include: [
            ...base.optimizeDeps.include,
            ...EMBED_SOLID_RUNTIME.filter((id) => !base.optimizeDeps.exclude.includes(id)).map(
              (id) => `@conciv/it > @conciv/app > ${id}`,
            ),
            ...EMBED_LATE_DISCOVERED_DEPENDENCIES,
          ],
        },
      }
    },
    configEnvironment: {
      order: 'post',
      async handler(name, environmentConfig, env) {
        dropIncludedFromExcludes(environmentConfig.optimizeDeps, managedExcludes)
        if (name !== 'client') return
        const entries = await addScanEntries(environmentConfig, projectRoot, widgetFiles)
        const solid = env.mode !== 'test' && (environmentConfig.resolve?.conditions ?? []).includes('solid')
        if (solid) solidOptimizeDeps ??= readSolidOptimizeDeps(projectRoot)
        return {
          optimizeDeps: {
            ...(entries === undefined ? {} : {entries}),
            ...(solid ? await solidOptimizeDeps : {}),
          },
        }
      },
    },
    async configResolved(config) {
      testing = config.mode === 'test'
      if (testing) return
      const {resolveConfig} = await import('@conciv/backend-defaults/backend')
      docked =
        options.widget !== false &&
        resolveConfig(options, config.root).enabled &&
        config.plugins.some((plugin) => plugin.name === 'vite:devtools')
    },
    async buildStart() {
      await runningEngine()
    },
    resolveId(id) {
      return resolveWidgetModule(id)
    },
    async load(id) {
      if (!isWidgetModule(id)) return null
      const engine = await runningEngine()
      const logs = engine?.logs.current() ?? readHostLogs(options, projectRoot)
      return loadWidgetModule(id, {
        apiBase: engine === undefined ? undefined : engineApiBase(engine),
        embedEntry: builtins.embedEntry ?? '@conciv/app',
        logRedact: logs.redact,
      })
    },
    transform: {
      filter: {id: STAMPED_SOURCES},
      handler(code, id) {
        if (options.enabled === false || options.widget === false || testing) return null
        const stamped = addSourceToJsx(code, id)
        if (stamped === undefined) return null
        const rewrite = stampsFromSource(code, stamped.code, this.getCombinedSourcemap())
        const mappings = rewrite.moves.size === 0 ? stamped.map.mappings : mapOfRewrite(stamped.map, rewrite.moves)
        return {code: rewrite.code, map: {...stamped.map, mappings}}
      },
    },
    transformIndexHtml: {
      order: 'pre',
      async handler(_html, ctx) {
        const {resolveConfig} = await import('@conciv/backend-defaults/backend')
        const cfg = resolveConfig(options, ctx.server?.config.root ?? process.cwd())
        const engine = cfg.enabled ? await runningEngine() : undefined
        if (!engine) return []
        return htmlTags(engine.port, {
          widget: widgetSettings(options.widget, docked),
          entry: docked ? WIDGET_DOCK_ROUTE : WIDGET_ROUTE,
        })
      },
    },
    async configureServer(server: ViteDevServer) {
      if (testing) return
      const {resolveConfig} = await import('@conciv/backend-defaults/backend')
      const cfg = resolveConfig(options, server.config.root)
      if (!cfg.enabled) return
      const agentPath = await installConcivBinShim(concivStateDir(cfg.stateRoot))
      const boot = () => bootEngine(server, options, agentPath, builtins.widgetPageDir)
      const acquire = acquireEngine(server, boot, shutdown)
      const engine = Effect.runSync(Effect.cached(Effect.suspend(() => acquire.pipe(Scope.provide(engineScope.scope)))))
      booting = {engine, server}
      server.httpServer?.once('close', () => void engineScope.close())
      mountWidget(server, () => Effect.runPromise(engine), options.widget)
    },
    async closeServer() {
      const closing = engineScope
      engineScope = makeEngineScope()
      await closing.close()
    },
  }
  return [concivPlugin, serverGate]
}
