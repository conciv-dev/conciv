import {existsSync, readFileSync} from 'node:fs'
import {basename, dirname, isAbsolute, join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {log} from 'evlog'
import {resolvePackageJSON} from 'pkg-types'
import {z} from 'zod'
import type {ConcivConfig} from '@conciv/types/config-types'
import {declaredEnforce, evaluatedAfter, type Enforce} from './hooks-order.js'

const PAGE_FILE_NAME = 'runtime-entry.js'

const PAGE_EXPORT = './runtime-entry'

const BUNDLER_FILE_NAME = 'bundler-hooks.js'

const BUNDLER_EXPORT = './bundler-hooks'

const HOOKS_DIR = 'dist'

const WIDGET_PACKAGE = '@conciv/app'

const HOST_PACKAGE = '@conciv/it'

export type Hooks = {
  readonly file: string
  readonly name: string
  readonly enforce: Enforce | undefined
  readonly builtin: boolean
}

type Kind = {readonly file: string; readonly export: string}

type PluginHooks = {readonly page: Hooks | undefined; readonly bundler: Hooks | undefined}

const PAGE_HOOKS: Kind = {file: PAGE_FILE_NAME, export: PAGE_EXPORT}

const BUNDLER_HOOKS: Kind = {file: BUNDLER_FILE_NAME, export: BUNDLER_EXPORT}

type Missing = {readonly declared: string}

function isPathEntry(entry: string): boolean {
  return entry.startsWith('.') || entry.startsWith('file://') || isAbsolute(entry)
}

function entryPath(entry: string, root: string): string {
  if (entry.startsWith('file://')) return fileURLToPath(entry)
  return entry.startsWith('.') || isAbsolute(entry) ? resolve(root, entry) : entry
}

const ExportTarget = z.union([z.string(), z.object({import: z.string().optional(), default: z.string().optional()})])

const Manifest = z.object({exports: z.record(z.string(), z.unknown()).optional()})

function exported(value: unknown): string | undefined {
  const parsed = ExportTarget.safeParse(value)

  if (!parsed.success) return undefined

  return typeof parsed.data === 'string' ? parsed.data : (parsed.data.import ?? parsed.data.default)
}

function declaredFile(directory: string, kind: Kind): string | undefined {
  try {
    const manifest = Manifest.safeParse(JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8')))
    const declared = manifest.success ? exported(manifest.data.exports?.[kind.export]) : undefined

    return declared === undefined ? undefined : resolve(directory, declared)
  } catch {
    return undefined
  }
}

export function hooksSource(file: string): string {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return ''
  }
}

export function inlineHooksPath(file: string): string {
  return join(dirname(file), `${basename(file, '.js')}.inline.js`)
}

function hooksFile(directory: string, kind: Kind): Hooks | Missing | undefined {
  const declared = declaredFile(directory, kind)
  const file = declared ?? join(directory, HOOKS_DIR, kind.file)

  if (existsSync(file))
    return {file, name: basename(directory), enforce: declaredEnforce(hooksSource(file)), builtin: false}

  return declared === undefined ? undefined : {declared: file}
}

function hooksIn(directory: string, entry: string): PluginHooks {
  const page = presentHooks(hooksFile(directory, PAGE_HOOKS), entry)
  const bundler = presentHooks(hooksFile(directory, BUNDLER_HOOKS), entry)

  return {page, bundler: bundler === undefined ? undefined : {...bundler, enforce: page?.enforce}}
}

function isMissing(found: Hooks | Missing | undefined): found is Missing {
  return found !== undefined && 'declared' in found
}

function presentHooks(found: Hooks | Missing | undefined, entry: string): Hooks | undefined {
  if (!isMissing(found)) return found

  log.error({
    message: "a plugin's manifest declares its hooks over a file that cannot be read, so they do not reach the page",
    action: 'unplugin',
    entry,
    export: PAGE_EXPORT,
    file: found.declared,
  })

  return undefined
}

async function pluginDirectory(entry: string, root: string): Promise<string | undefined> {
  if (isPathEntry(entry)) return entryPath(entry, root)

  try {
    return dirname(await resolvePackageJSON(entry, {url: root}))
  } catch (error) {
    log.error({
      message: 'a configured plugin could not be read, so no hooks of its reach the page',
      action: 'unplugin',
      entry,
      error,
    })

    return undefined
  }
}

async function pluginHooks(entry: string, root: string): Promise<PluginHooks> {
  const directory = await pluginDirectory(entry, root)

  return directory === undefined ? {page: undefined, bundler: undefined} : hooksIn(directory, entry)
}

async function packageDirectory(name: string, url: string): Promise<string | undefined> {
  try {
    return dirname(await resolvePackageJSON(name, {url}))
  } catch {
    return undefined
  }
}

function besideThisPackage(): string | undefined {
  try {
    return dirname(dirname(fileURLToPath(import.meta.resolve(WIDGET_PACKAGE))))
  } catch {
    return undefined
  }
}

async function widgetDirectory(root: string): Promise<string | undefined> {
  const host = await packageDirectory(HOST_PACKAGE, root)
  const bases = host === undefined ? [root] : [root, host]

  for (const base of bases) {
    const found = await packageDirectory(WIDGET_PACKAGE, base)

    if (found !== undefined) return found
  }

  return besideThisPackage()
}

function asBuiltin({page, bundler}: PluginHooks): PluginHooks {
  return {
    page: page === undefined ? undefined : {...page, builtin: true},
    bundler: bundler === undefined ? undefined : {...bundler, builtin: true},
  }
}

async function builtinHooks(root: string): Promise<PluginHooks> {
  const directory = await widgetDirectory(root)

  if (directory !== undefined) return asBuiltin(hooksIn(directory, WIDGET_PACKAGE))

  log.error({
    message: 'the app the widget mounts could not be read, so no hooks of a built-in reach the page',
    action: 'unplugin',
    root,
  })

  return {page: undefined, bundler: undefined}
}

async function resolvedHooks(plugins: ConcivConfig['plugins'], root: string): Promise<readonly PluginHooks[]> {
  const entries = (plugins ?? []).map((plugin) => (typeof plugin === 'string' ? plugin : plugin[0]))

  return [await builtinHooks(root), ...(await Promise.all(entries.map((entry) => pluginHooks(entry, root))))]
}

function byEnforce(found: readonly (Hooks | undefined)[]): readonly Hooks[] {
  return found
    .filter((hooks) => hooks !== undefined)
    .toSorted((one, other) => evaluatedAfter(one.enforce) - evaluatedAfter(other.enforce))
}

function withUniqueNames(found: readonly Hooks[]): readonly Hooks[] {
  const taken = new Map<string, number>()

  return found.map((hooks) => {
    const used = taken.get(hooks.name) ?? 0
    taken.set(hooks.name, used + 1)

    return used === 0 ? hooks : {...hooks, name: `${hooks.name}-${used + 1}`}
  })
}

export async function bundlerHooksFiles(plugins: ConcivConfig['plugins'], root: string): Promise<readonly Hooks[]> {
  return byEnforce((await resolvedHooks(plugins, root)).map((hooks) => hooks.bundler))
}

export async function pageHooksFiles(plugins: ConcivConfig['plugins'], root: string): Promise<readonly Hooks[]> {
  return withUniqueNames(byEnforce((await resolvedHooks(plugins, root)).map((hooks) => hooks.page)))
}
