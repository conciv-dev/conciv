import {pathToFileURL} from 'node:url'
import {log} from 'evlog'
import type {UnpluginOptions} from 'unplugin'
import {z} from 'zod'
import {isScriptModule} from './plugin-bundlers.js'

type Transformed = string | {readonly code: string; readonly map?: unknown} | null | undefined | void

type Transform = (code: string, id: string) => Transformed | Promise<Transformed>

type Resolved = string | {readonly id: string; readonly external?: boolean} | null | undefined | void

type ResolveId = (source: string, importer: string | undefined) => Resolved | Promise<Resolved>

type Loaded = string | {readonly code: string; readonly map?: unknown} | null | undefined | void

type Load = (id: string) => Loaded | Promise<Loaded>

type Declared = {
  readonly name: string
  readonly transform: readonly Transform[]
  readonly resolveId: readonly ResolveId[]
  readonly load: readonly Load[]
}

type Context = {
  readonly inject: (fn: unknown) => void
  readonly transform: (hook: Transform) => void
  readonly resolveId: (hook: ResolveId) => void
  readonly load: (hook: Load) => void
}

type Declaration = (ctx: Context) => void

export type BundlerHooks = {readonly file: string; readonly name: string}

function isDeclaration(value: unknown): value is Declaration {
  return typeof value === 'function'
}

const Coded = z.union([z.string(), z.object({code: z.string()})])

const Declaring = z.object({default: z.unknown()})

function readCode(result: Transformed | Loaded): string | undefined {
  const parsed = Coded.safeParse(result)

  if (!parsed.success) return undefined

  return typeof parsed.data === 'string' ? parsed.data : parsed.data.code
}

async function loadDeclared(hooks: BundlerHooks): Promise<Declared | undefined> {
  const imported = Declaring.safeParse(await import(pathToFileURL(hooks.file).href))
  const declare = imported.success ? imported.data.default : undefined

  if (!isDeclaration(declare)) return undefined

  const transform: Transform[] = []
  const resolveId: ResolveId[] = []
  const load: Load[] = []

  declare({
    inject: () => {},
    transform: (hook) => void transform.push(hook),
    resolveId: (hook) => void resolveId.push(hook),
    load: (hook) => void load.push(hook),
  })

  if (transform.length + resolveId.length + load.length === 0) return undefined

  return {name: hooks.name, transform, resolveId, load}
}

export async function declaredHooks(found: readonly BundlerHooks[]): Promise<readonly Declared[]> {
  const declared = await Promise.all(
    found.map(async (hooks) => {
      try {
        return await loadDeclared(hooks)
      } catch (error) {
        log.error({
          message: "a plugin's bundler hooks could not be read, so the build runs without them",
          action: 'unplugin',
          plugin: hooks.name,
          file: hooks.file,
          error,
        })

        return undefined
      }
    }),
  )

  return declared.filter((plugin) => plugin !== undefined)
}

export async function transformDeclared(
  plugins: readonly Declared[],
  failed: Set<string>,
  code: string,
  id: string,
): Promise<string | null> {
  let current = code

  for (const plugin of plugins) {
    if (failed.has(plugin.name)) continue

    for (const hook of plugin.transform) {
      try {
        current = readCode(await hook(current, id)) ?? current
      } catch (error) {
        failed.add(plugin.name)
        log.error({
          message: "a plugin's transform failed, so the build runs without that plugin's bundler hooks",
          action: 'unplugin',
          plugin: plugin.name,
          module: id,
          error,
        })
      }
    }
  }

  return current === code ? null : current
}

export function concivBundlerHooks(files: () => Promise<readonly BundlerHooks[]>): UnpluginOptions {
  const asked: {declared: Promise<readonly Declared[]> | undefined} = {declared: undefined}
  const declared = () => (asked.declared ??= files().then(declaredHooks))
  const failed = new Set<string>()
  const live = async () => (await declared()).filter((plugin) => !failed.has(plugin.name))

  const transform = async (code: string, id: string) => transformDeclared(await declared(), failed, code, id)

  const resolveId = async (source: string, importer: string | undefined) => {
    for (const plugin of await live())
      for (const hook of plugin.resolveId) {
        try {
          const resolved = await hook(source, importer)

          if (typeof resolved === 'string') return resolved
          if (typeof resolved === 'object' && resolved !== null) return resolved
        } catch (error) {
          failed.add(plugin.name)
          log.error({
            message: "a plugin's resolveId failed, so the build runs without that plugin's bundler hooks",
            action: 'unplugin',
            plugin: plugin.name,
            source,
            error,
          })
        }
      }

    return null
  }

  const load = async (id: string) => {
    for (const plugin of await live())
      for (const hook of plugin.load) {
        try {
          const loaded = readCode(await hook(id))

          if (loaded !== undefined) return loaded
        } catch (error) {
          failed.add(plugin.name)
          log.error({
            message: "a plugin's load failed, so the build runs without that plugin's bundler hooks",
            action: 'unplugin',
            plugin: plugin.name,
            module: id,
            error,
          })
        }
      }

    return null
  }

  return {
    name: 'conciv:bundler-hooks',
    transformInclude: isScriptModule,
    loadInclude: isScriptModule,
    transform,
    resolveId,
    load,
    vite: {apply: 'serve', enforce: 'pre', transform, resolveId, load},
  }
}
