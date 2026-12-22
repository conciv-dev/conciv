import {z} from 'zod'
import * as effect from 'effect'
import * as zod from 'zod'
import * as solid from 'solid-js'
import * as solidWeb from 'solid-js/web'
import * as solidStore from 'solid-js/store'
import * as pluginApi from '@conciv/frontend-plugin-api'
import * as pluginApiPage from '@conciv/frontend-plugin-api/page'
import * as pluginApiGrab from '@conciv/frontend-plugin-api/grab'
import * as protocolRpc from '@conciv/protocol/schema/rpc'
import * as errors from '@conciv/errors'
import * as client from '@conciv/client'
import type {Plugin} from '@conciv/frontend-plugin-api'
import {isBundlerHook, type Entry} from '@conciv/frontend-plugin-api/host'
import type {PluginModule} from '@conciv/plugin-split'
import type {PluginChunk} from './installed'
import type {BridgePluginExperimental} from './startup'
import {widgetPluginErrors} from '@conciv/errors'

const modules = {
  effect,
  '@conciv/frontend-plugin-api': pluginApi,
  '@conciv/protocol/schema/rpc': protocolRpc,
  zod,
  '@conciv/errors': errors,
  'solid-js': solid,
  'solid-js/web': solidWeb,
  'solid-js/store': solidStore,
  '@conciv/client': client,
  '@conciv/frontend-plugin-api/page': pluginApiPage,
  '@conciv/frontend-plugin-api/grab': pluginApiGrab,
} satisfies Record<PluginModule, object>

const chunkFile = /^\.\/([\w.-]+\.cjs)$/

export async function pluginDefinition(
  id: string,
  experimental: Pick<BridgePluginExperimental, 'code' | 'chunks' | 'file'>,
  fetchChunks: (file: string) => Promise<readonly PluginChunk[]>,
): Promise<Entry> {
  const loaded = new Map<string, object>(Object.entries(modules))
  const evaluated = new Map<string, object>()

  const evaluate = (chunks: readonly PluginChunk[]) =>
    chunks.forEach((chunk) => {
      if (!evaluated.has(chunk.file))
        evaluated.set(chunk.file, evaluatePluginChunk(chunk.code, {require: requireFrom(chunk.file)}))
    })

  const requireFrom = (requirer: string) => (name: string) => {
    if (name === `./${experimental.file}`) return evaluated.get(experimental.file) ?? unfinishedEntry(requirer)

    const file = chunkFile.exec(name)?.[1]

    if (file !== undefined) return evaluated.get(file) ?? unloadedChunk(requirer, file)

    const module = loaded.get(name)

    if (module) return module

    if (mainOnlyModule(name)) return inertModule(name)

    throw widgetPluginErrors.MODULE_NOT_SHARED({name})
  }

  const described = (requirer: string) => (requirer === experimental.file ? 'bundle' : `chunk ${requirer}`)

  const unfinishedEntry = (requirer: string) => {
    throw widgetPluginErrors.ENTRY_NOT_EVALUATED({requirer: described(requirer), entry: experimental.file})
  }

  const unloadedChunk = (requirer: string, file: string): Promise<object> => {
    if (!evaluated.has(requirer)) throw widgetPluginErrors.CHUNK_NOT_SENT({requirer: described(requirer), file})

    return fetchChunks(file).then((chunks) => {
      evaluate(chunks)

      return evaluated.get(file) ?? Promise.reject(widgetPluginErrors.CHUNK_MISSING({file}))
    })
  }

  const bundle = await Promise.try(() => {
    evaluate(experimental.chunks)
    const value = evaluatePluginBundle(experimental.code, {require: requireFrom(experimental.file)})
    evaluated.set(experimental.file, value.exports)

    return value
  }).then(
    (value) => ({ok: true as const, value}),
    (cause: unknown) => ({ok: false as const, cause}),
  )

  if (!bundle.ok) return {id, windowEntry: () => Promise.reject(bundle.cause)}

  const setup = bundleSetup(bundle.value)

  return {
    ...bundle.value.definition,
    id,
    windowEntry: async () => {
      const real = await setup()

      return {default: (ctx: never) => real?.(ctx)}
    },
  }
}

function isSplitSetup(value: unknown): value is SplitSetup {
  return typeof value === 'function'
}

function bundleSetup(bundle: PluginBundle): SplitSetup {
  const split: unknown = '__splitSetup' in bundle.exports ? bundle.exports.__splitSetup : undefined

  return isSplitSetup(split) ? split : () => Promise.resolve(bundle.setup)
}

const nodeBuiltins: readonly string[] = [
  'assert',
  'assert/strict',
  'async_hooks',
  'buffer',
  'child_process',
  'cluster',
  'console',
  'constants',
  'crypto',
  'dgram',
  'diagnostics_channel',
  'dns',
  'dns/promises',
  'domain',
  'events',
  'fs',
  'fs/promises',
  'http',
  'http2',
  'https',
  'inspector',
  'inspector/promises',
  'module',
  'net',
  'os',
  'path',
  'path/posix',
  'path/win32',
  'perf_hooks',
  'process',
  'punycode',
  'querystring',
  'readline',
  'readline/promises',
  'repl',
  'stream',
  'stream/consumers',
  'stream/promises',
  'stream/web',
  'string_decoder',
  'sys',
  'timers',
  'timers/promises',
  'tls',
  'trace_events',
  'tty',
  'url',
  'util',
  'util/types',
  'v8',
  'vm',
  'wasi',
  'worker_threads',
  'zlib',
]

function mainOnlyModule(name: string) {
  return name.startsWith('node:') || nodeBuiltins.includes(name)
}

type InertModule = () => void

function inertModule(name: string): InertModule {
  const label = `[inert module ${name}]`

  const handler: ProxyHandler<InertModule> = {
    get(_, key) {
      if (key === 'then') return undefined

      if (key === Symbol.toPrimitive || key === 'toString') return () => label

      if (key === Symbol.hasInstance) return () => false

      return placeholder
    },
    set: () => true,
    defineProperty: () => true,
    deleteProperty: () => true,
    apply: () => placeholder,
    construct: () => placeholder,
  }

  const placeholder = new Proxy<InertModule>(function inert() {}, handler)

  return placeholder
}

type BundlePlugin = Plugin.Declarations & {
  readonly setup?: (ctx: never) => Plugin.Cleanup | void
}

type SplitSetup = () => Promise<BundlePlugin['setup']>

type PluginBundle = {
  readonly definition: Plugin.Declarations
  readonly setup?: (ctx: never) => Plugin.Cleanup | void
  readonly exports: object
}

type PluginBundleHost = {
  require(name: string): object
}

function evaluatePluginBundle(code: string, host: PluginBundleHost): PluginBundle {
  const exports = evaluatePluginChunk(code, host)
  const plugin = 'default' in exports ? exports.default : exports

  if (!matchesPlugin(plugin)) {
    const decoded = BundleDefinition.safeParse(plugin)
    const problem = decoded.success ? 'it does not match' : z.prettifyError(decoded.error)

    throw widgetPluginErrors.BUNDLE_NOT_PLUGIN({problem})
  }

  const {setup, ...definition} = plugin

  if (!setup) throw widgetPluginErrors.BUNDLE_NO_SETUP()

  return {definition, setup, exports}
}

type BundleModule = {exports: object}

function evaluatePluginChunk(code: string, host: PluginBundleHost): object {
  const module: BundleModule = {exports: {}}

  new Function('require', 'module', 'exports', code)(host.require, module, module.exports)

  return module.exports
}

const BundleDefinition = z.object({
  stores: z
    .record(
      z.string(),
      z.object({
        scope: z.enum(['global', 'project', 'session']),
        schema: z.custom(isStandardSchema),
        encode: z.custom((encode) => typeof encode === 'function').optional(),
      }),
    )
    .optional(),
  icons: z.record(z.string(), z.string()).optional(),
  setup: z.custom((value) => typeof value === 'function').optional(),
  hooks: z.custom(isBundlerHook).optional(),
  enforce: z.enum(['pre', 'post']).optional(),
})

function matchesPlugin(plugin: unknown): plugin is BundlePlugin {
  return BundleDefinition.safeParse(plugin).success
}

const StandardProps = z.object({validate: z.custom((validate) => typeof validate === 'function')})

function isStandardSchema(value: unknown) {
  if (typeof value !== 'object' && typeof value !== 'function') return false
  if (value === null) return false
  return StandardProps.safeParse(Reflect.get(value, '~standard')).success
}
