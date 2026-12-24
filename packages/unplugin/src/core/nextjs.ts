import {createHash} from 'node:crypto'
import {existsSync} from 'node:fs'
import {readFile} from 'node:fs/promises'
import {join, relative, resolve, sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {log} from 'evlog'
import getPort from 'get-port'
import {z} from 'zod'
import {ConcivConfigSchema, type ConcivConfig} from '@conciv/types/config-types'
import {readHostLogs, startHostLog} from './host-log.js'
import {bundlerHooksFiles, inlineHooksPath, pageHooksFiles} from './hooks-files.js'
import {hooksAliasId} from './page-hooks.js'
import {concivStateDir} from '@conciv/home/state-dir'
import type * as Boot from './boot.js'
import {causeFrom, unpluginErrors} from '@conciv/errors'

export const CONCIV_DEFAULT_PORT = 24170

export const WIDGET_START_SPECIFIER = '@conciv/widget-start'
const WIDGET_PORT_KEY = 'NEXT_PUBLIC_CONCIV_PORT'

const WIDGET_LOG_REDACT_KEY = 'NEXT_PUBLIC_CONCIV_LOG_REDACT'

type TurbopackConfig = {resolveAlias?: Record<string, unknown>; rules?: Record<string, unknown>; [key: string]: unknown}
type WebpackEntry = () => Promise<Record<string, unknown>>
type PageHooks = {readonly file: string; readonly name: string; readonly builtin: boolean}

type PreludeLoader = {
  readonly loader: string
  readonly options: {
    readonly specifiers: readonly string[]
    readonly root: string
    readonly inline?: readonly string[]
    readonly entry?: string
  }
}

type BundlerLoader = {
  readonly loader: string
  readonly options: {readonly hooks: readonly {file: string; name: string}[]; readonly root: string}
}

type WebpackConfig = {
  entry?: WebpackEntry
  resolve?: {alias?: Record<string, string | false>}
  module?: {rules?: unknown[]}
}
type WebpackContext = {nextRuntime?: string; dev?: boolean; dir?: string; config?: {pageExtensions?: string[]}}
type WebpackHook = (config: WebpackConfig, context: WebpackContext) => WebpackConfig

type ConfigWithEnv = {
  env?: Record<string, string | undefined>
  serverExternalPackages?: string[]
  turbopack?: TurbopackConfig
  webpack?: WebpackHook
}

type WithConcivResult<T> = Omit<T, 'env' | 'serverExternalPackages' | 'turbopack' | 'webpack'> & {
  env: Record<string, string | undefined>
  serverExternalPackages: string[]
  turbopack?: TurbopackConfig
  webpack?: WebpackHook
}

const ENGINE_EXTERNALS = ['@conciv/it', '@conciv/unplugin', '@conciv/backend', '@conciv/home', '@conciv/harness']
const EDGE_REGISTER_ENTRIES = ['@conciv/it/plugin/nextjs', '@conciv/unplugin/nextjs']
const BOOT_FILE = './core/boot.js'
const PRELUDE_LOADER_FILE = './nextjs/prelude-loader.js'
const BUNDLER_LOADER_FILE = './nextjs/bundler-hooks-loader.js'
const PRELUDE_GLOBS = ['*.js', '*.jsx', '*.mjs', '*.cjs', '*.ts', '*.tsx', '*.mts', '*.cts']

const PRELUDE_TEST = /\.(?:[cm]?js|jsx|[cm]?ts|tsx)$/u

const IN_DEPENDENCIES = /(?:^|[\\/])node_modules[\\/]/u

function fromRoot(root: string, file: string): string {
  const path = relative(root, file).split(sep).join('/')

  return path.startsWith('.') ? path : `./${path}`
}

type HooksAliases = {
  readonly forTurbopack: Record<string, string>
  readonly forWebpack: Record<string, string>
}

function hooksAliases(files: readonly PageHooks[], root: string, inlined: readonly string[]): HooksAliases {
  const entries = files.map((hooks) => {
    const path = fromRoot(root, hooks.file)

    if (path.startsWith('..') && !inlined.includes(inlineHooksPath(hooks.file))) {
      log.warn({
        message:
          "a plugin's hooks resolve outside the app, so on Next they run after the app's framework and may miss what they instrument",
        action: 'unplugin',
        plugin: hooks.name,
        file: hooks.file,
        path,
      })
    }

    return {id: hooksAliasId(hooks.name), path, file: hooks.file}
  })

  return {
    forTurbopack: Object.fromEntries(entries.map(({id, path}) => [id, path])),
    forWebpack: Object.fromEntries(entries.map(({id, file}) => [id, file])),
  }
}

const CLIENT_ENTRY = 'instrumentation-client'

const ENTRY_EXTENSIONS = ['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'mts', 'cts']

function findClientEntry(root: string): string | undefined {
  return [root, join(root, 'src')]
    .flatMap((base) => ENTRY_EXTENSIONS.map((extension) => join(base, `${CLIENT_ENTRY}.${extension}`)))
    .find(existsSync)
}

function preludeLoaders(files: readonly PageHooks[], root: string): readonly PreludeLoader[] {
  if (files.length === 0) return []

  const loader = fileURLToPath(new URL(PRELUDE_LOADER_FILE, import.meta.url))
  const specifiers = files.map((hooks) => hooksAliasId(hooks.name))

  return [{loader, options: {specifiers, root}}]
}

function inlinedNames(use: readonly PreludeLoader[]): readonly string[] {
  return use.flatMap(({options}) => (options.inline === undefined ? [] : options.inline))
}

function leavesTheApp(file: string, root: string): boolean {
  return fromRoot(root, file).startsWith('..')
}

function pastedIntoTheEntry(files: readonly PageHooks[], root: string): readonly PageHooks[] {
  return files.filter((hooks) => hooks.builtin && leavesTheApp(hooks.file, root))
}

function inliningLoaders(files: readonly PageHooks[], root: string): readonly PreludeLoader[] {
  if (files.length === 0) return []

  const entry = findClientEntry(root)
  const pasted = pastedIntoTheEntry(files, root)
  const inline = pasted.map((hooks) => inlineHooksPath(hooks.file)).filter((file) => existsSync(file))

  if (entry === undefined || pasted.length === 0 || inline.length !== pasted.length) return preludeLoaders(files, root)

  const loader = fileURLToPath(new URL(PRELUDE_LOADER_FILE, import.meta.url))
  const specifiers = files.filter((hooks) => !pasted.includes(hooks)).map((hooks) => hooksAliasId(hooks.name))

  return [{loader, options: {specifiers, root, inline, entry}}]
}

async function bundlerLoaders(plugins: ConcivConfig['plugins'], root: string): Promise<readonly BundlerLoader[]> {
  const files = await bundlerHooksFiles(plugins, root)
  const loader = fileURLToPath(new URL(BUNDLER_LOADER_FILE, import.meta.url))

  return files.length === 0 ? [] : [{loader, options: {hooks: files.map(({file, name}) => ({file, name})), root}}]
}

function alongside(existing: unknown, ours: Record<string, unknown>): unknown[] {
  if (existing === undefined) return [ours]

  return Array.isArray(existing) ? [ours, ...existing] : [ours, existing]
}

function preludeRules(
  declared: Record<string, unknown> | undefined,
  root: string,
  use: readonly PreludeLoader[],
  hooks: readonly BundlerLoader[],
): Record<string, unknown> | undefined {
  const loaders = [...hooks, ...use.toReversed()]

  if (loaders.length === 0) return undefined

  const ours = {loaders, condition: {not: {path: IN_DEPENDENCIES}}}

  return Object.fromEntries(PRELUDE_GLOBS.map((glob) => [glob, alongside(declared?.[glob], ours)]))
}

function addPreludeRule(
  config: WebpackConfig,
  root: string,
  use: readonly PreludeLoader[],
  hooks: readonly BundlerLoader[],
): void {
  try {
    const module = config.module ?? {}
    module.rules = [
      ...(module.rules ?? []),
      {test: PRELUDE_TEST, include: root, exclude: IN_DEPENDENCIES, use: [...use, ...hooks]},
    ]
    config.module = module
  } catch (error) {
    log.error({
      message: "a plugin's hooks could not be added to the webpack build, so they do not reach the page",
      action: 'unplugin',
      error,
    })
  }
}

function findInstrumentationFile(dir: string, pageExtensions: string[]): string | undefined {
  const hasRootRoutes = existsSync(join(dir, 'app')) || existsSync(join(dir, 'pages'))
  const base = hasRootRoutes ? dir : join(dir, 'src')
  return pageExtensions.map((extension) => join(base, `instrumentation.${extension}`)).find(existsSync)
}

function compileInstrumentationFirst(config: WebpackConfig, context: WebpackContext): void {
  if (context.dev !== true || context.nextRuntime !== 'nodejs') return
  const {entry} = config
  if (entry === undefined || context.dir === undefined) return
  const file = findInstrumentationFile(context.dir, context.config?.pageExtensions ?? [])
  if (file === undefined) return
  config.entry = async () => ({
    ...(await entry()),
    instrumentation: {import: file, filename: 'instrumentation.js', layer: 'instrument'},
  })
}

const PROJECT_PORT_SPREAD = 1000
const ServerStateSchema = z.object({port: z.number().int().min(1).max(65535)})

async function readServerState(file: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch {
    return undefined
  }
}

async function readRecordedPort(stateRoot: string): Promise<number | undefined> {
  const parsed = ServerStateSchema.safeParse(await readServerState(join(concivStateDir(stateRoot), 'server.json')))
  return parsed.success ? parsed.data.port : undefined
}

function projectPort(stateRoot: string): number {
  const digest = createHash('sha256').update(resolve(stateRoot)).digest()
  return CONCIV_DEFAULT_PORT + (digest.readUInt32BE(0) % PROJECT_PORT_SPREAD)
}

export async function chooseEnginePort(asked: number | undefined, stateRoot: string): Promise<number> {
  const preferred = asked ?? (await readRecordedPort(stateRoot)) ?? projectPort(stateRoot)
  return getPort({port: preferred})
}

function loadedEnginePort(): number | undefined {
  const loaded = process.env.CONCIV_OPTIONS
  if (loaded === undefined) return undefined
  return readConcivOptions(loaded).port
}

export async function withConciv<T extends object>(
  nextConfig: T = {} as T,
  options: ConcivConfig = {},
): Promise<WithConcivResult<T>> {
  const base = nextConfig as ConfigWithEnv
  const baseEnv = base.env ?? {}
  const baseExternals = base.serverExternalPackages ?? []
  const serverExternalPackages = [...new Set([...baseExternals, ...ENGINE_EXTERNALS])]
  if (options.enabled === false) return {...nextConfig, env: baseEnv, serverExternalPackages}
  const port = loadedEnginePort() ?? (await chooseEnginePort(options.port, options.stateRoot ?? process.cwd()))
  const resolved: ConcivConfig = {...options, port}
  const widgetOff = options.widget === false
  const logs = readHostLogs(options, process.cwd())
  const widgetEnv = widgetOff
    ? {}
    : {
        [WIDGET_PORT_KEY]: String(port),
        [WIDGET_LOG_REDACT_KEY]: String(logs.redact),
      }
  const concivEnv = {...widgetEnv, CONCIV_OPTIONS: JSON.stringify(resolved)}
  const userEnv = widgetOff
    ? Object.fromEntries(Object.entries(baseEnv).filter(([key]) => key !== WIDGET_PORT_KEY))
    : baseEnv
  if (widgetOff) Reflect.deleteProperty(process.env, WIDGET_PORT_KEY)
  for (const [key, value] of Object.entries(concivEnv)) {
    if (process.env[key] === undefined) process.env[key] = value
  }
  const files = await pageHooksFiles(options.plugins, process.cwd())
  const preludeUse = inliningLoaders(files, process.cwd())
  const hooksUse = await bundlerLoaders(options.plugins, process.cwd())
  const prelude = preludeRules(base.turbopack?.rules, process.cwd(), preludeUse, hooksUse)
  const aliases = hooksAliases(files, process.cwd(), inlinedNames(preludeUse))
  const userWebpack = base.webpack
  const webpack: WebpackHook = (config, context) => {
    const resolveConfig = config.resolve ?? {}
    const alias: Record<string, string | false> = {...resolveConfig.alias, ...aliases.forWebpack}
    if (context.nextRuntime === 'edge') for (const entry of EDGE_REGISTER_ENTRIES) alias[entry] = false
    resolveConfig.alias = alias
    config.resolve = resolveConfig
    compileInstrumentationFirst(config, context)
    if (preludeUse.length + hooksUse.length > 0) addPreludeRule(config, process.cwd(), preludeUse, hooksUse)
    return userWebpack ? userWebpack(config, context) : config
  }
  return {
    ...nextConfig,
    env: {...userEnv, ...concivEnv},
    serverExternalPackages,
    turbopack: {
      ...base.turbopack,
      ...(Object.keys(aliases.forTurbopack).length === 0
        ? {}
        : {resolveAlias: {...base.turbopack?.resolveAlias, ...aliases.forTurbopack}}),
      ...(prelude === undefined ? {} : {rules: {...base.turbopack?.rules, ...prelude}}),
    },
    webpack,
  }
}

export async function register(): Promise<void> {
  if (process.env.NODE_ENV === 'production') return
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const options = readConcivOptions(process.env.CONCIV_OPTIONS ?? '{}')
  if (options.enabled === false) return
  startHostLog(options, process.cwd())
  const boot: typeof Boot = await importBesideEntry(BOOT_FILE)
  await boot.makeEngineBooter(options, process.cwd(), {})()
}

function importBesideEntry(file: string) {
  return import(/* webpackIgnore: true */ new URL(file, new URL(import.meta.url)).href)
}

function readConcivOptions(text: string): ConcivConfig {
  const parsed = ConcivConfigSchema.safeParse(parseJson(text))
  if (parsed.success) return parsed.data
  throw unpluginErrors.INVALID_OPTIONS({reason: parsed.error.message})
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch (error) {
    throw unpluginErrors.OPTIONS_NOT_JSON(causeFrom(error))
  }
}
