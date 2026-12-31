import {z} from 'zod'
import getPort from 'get-port'
import {existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import type * as Boot from './boot.js'
import {createRequire} from 'node:module'
import {readFile} from 'node:fs/promises'
import {concivStateDir} from '@conciv/home/state-dir'
import {readHostLogs, startHostLog} from './host-log.js'
import {causeFrom, unpluginErrors} from '@conciv/errors'
import {dirname, join, relative, resolve, sep} from 'node:path'
import {type ConcivConfig, ConcivConfigSchema} from '@conciv/types/config-types'

export const CONCIV_DEFAULT_PORT = 24170

export const WIDGET_START_SPECIFIER = '@conciv/widget-start'
const WIDGET_PORT_KEY = 'NEXT_PUBLIC_CONCIV_PORT'

const WIDGET_LOG_REDACT_KEY = 'NEXT_PUBLIC_CONCIV_LOG_REDACT'

type TurbopackConfig = {
  resolveAlias?: Record<string, unknown>
  rules?: Record<string, unknown>
  [key: string]: unknown
}
type WebpackEntry = () => Promise<Record<string, unknown>>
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
  instrumentationClientInject?: string[]
  turbopack?: TurbopackConfig
  webpack?: WebpackHook
}

type WithConcivResult<T> = Omit<
  T,
  'env' | 'serverExternalPackages' | 'instrumentationClientInject' | 'turbopack' | 'webpack'
> & {
  env: Record<string, string | undefined>
  serverExternalPackages: string[]
  instrumentationClientInject?: string[]
  turbopack?: TurbopackConfig
  webpack?: WebpackHook
}

const ENGINE_EXTERNALS = ['@conciv/it', '@conciv/unplugin', '@conciv/backend', '@conciv/home', '@conciv/harness']
const EDGE_REGISTER_ENTRIES = ['@conciv/it/plugin/nextjs', '@conciv/unplugin/nextjs']
const BOOT_FILE = './core/boot.js'
const PREAMBLE_SPECIFIER = '@conciv/unplugin/nextjs/preambles'

function preambleModules() {
  const resolveModule = createRequire(import.meta.url).resolve
  const client = resolveModule(PREAMBLE_SPECIFIER)
  const loader = join(dirname(resolveModule('@conciv/unplugin/package.json')), 'dist/nextjs/preamble-loader.cjs')
  const path = relative(process.cwd(), client).split(sep).join('/')
  const ruleKey = path.replaceAll(/[\\[\]{}*?]/g, '\\$&')
  return {client, alias: `./${path}`, ruleKey, loader}
}

function turbopackWithPreambles(
  base: TurbopackConfig | undefined,
  preambles: ReturnType<typeof preambleModules> | undefined,
): TurbopackConfig {
  if (!preambles) return {...base}
  const rules = base?.rules ?? {}
  const existing = rules[preambles.ruleKey]
  const rule = {loaders: [preambles.loader]}
  return {
    ...base,
    resolveAlias: {...base?.resolveAlias, [PREAMBLE_SPECIFIER]: preambles.alias},
    rules: {...rules, [preambles.ruleKey]: existing === undefined ? rule : [existing, rule].flat()},
  }
}

function addWebpackPreambleRule(config: WebpackConfig, preambles: ReturnType<typeof preambleModules>): void {
  const module = (config.module ??= {})
  const rules = (module.rules ??= [])
  rules.push({test: (file: string) => file === preambles.client, loader: preambles.loader})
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
  const widgetOff = options.widget === false
  const preambles = widgetOff || process.env.NODE_ENV === 'production' ? undefined : preambleModules()
  const port = loadedEnginePort() ?? (await chooseEnginePort(options.port, options.stateRoot ?? process.cwd()))
  const resolved: ConcivConfig = {...options, port}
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
  const userWebpack = base.webpack
  const webpack: WebpackHook = (config, context) => {
    const resolveConfig = config.resolve ?? {}
    const alias: Record<string, string | false> = {...resolveConfig.alias}
    if (context.nextRuntime === 'edge') for (const entry of EDGE_REGISTER_ENTRIES) alias[entry] = false
    resolveConfig.alias = alias
    config.resolve = resolveConfig
    compileInstrumentationFirst(config, context)
    if (preambles && context.dev && !context.nextRuntime) {
      alias[PREAMBLE_SPECIFIER] = preambles.client
      addWebpackPreambleRule(config, preambles)
    }
    return userWebpack ? userWebpack(config, context) : config
  }
  return {
    ...nextConfig,
    env: {...userEnv, ...concivEnv},
    serverExternalPackages,
    ...(preambles && {instrumentationClientInject: [...(base.instrumentationClientInject ?? []), PREAMBLE_SPECIFIER]}),
    turbopack: turbopackWithPreambles(base.turbopack, preambles),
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
