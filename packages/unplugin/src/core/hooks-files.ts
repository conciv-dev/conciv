import {existsSync, readdirSync, readFileSync, statSync} from 'node:fs'
import {basename, dirname, isAbsolute, join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {log} from 'evlog'
import {resolvePackageJSON} from 'pkg-types'
import {declaresHooks} from '@conciv/backend-plugin-api/host'
import type {ConcivConfig} from '@conciv/types/config-types'
import {declaredEnforce, evaluatedAfter, type Enforce} from './hooks-order.js'

const SOURCE_DIRECTORY = 'conciv'

const SOURCE_PLUGIN_DIRS: readonly string[] = ['plugin', 'plugins']

const PUBLISHED_OUT_DIR = 'dist'

const WIDGET_PACKAGE = '@conciv/app'

const PAGE_HALF = 'page-half.js'

const PAGE_HALF_INLINE = 'page-half.inline.js'

const BUNDLER_HALF = 'bundler-hooks.js'

const HOST_PACKAGE = '@conciv/it'

export type Hooks = {
  readonly file: string
  readonly name: string
  readonly enforce: Enforce | undefined
  readonly builtin: boolean
}

type PluginHooks = {readonly page: Hooks | undefined; readonly bundler: Hooks | undefined}

function isPathEntry(entry: string): boolean {
  return entry.startsWith('.') || entry.startsWith('file://') || isAbsolute(entry)
}

function entryPath(entry: string, root: string): string {
  if (entry.startsWith('file://')) return fileURLToPath(entry)
  return entry.startsWith('.') || isAbsolute(entry) ? resolve(root, entry) : entry
}

export function hooksSource(file: string): string {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return ''
  }
}

export function inlineHooksPath(file: string): string {
  return join(dirname(file), PAGE_HALF_INLINE)
}

function hooksFile(directory: string, name: string): Hooks | undefined {
  const candidates = [join(directory, PUBLISHED_OUT_DIR, name), join(directory, name)]
  const file = candidates.find((candidate) => existsSync(candidate))

  if (file === undefined) return undefined

  return {file, name: basename(directory), enforce: declaredEnforce(hooksSource(file)), builtin: false}
}

function locateHooks(directory: string): PluginHooks {
  const page = hooksFile(directory, PAGE_HALF)
  const bundler = hooksFile(directory, BUNDLER_HALF)

  return {page, bundler: bundler === undefined ? undefined : {...bundler, enforce: page?.enforce}}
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

  return directory === undefined ? {page: undefined, bundler: undefined} : sourcePluginHooks(directory)
}

async function sourcePluginHooks(directory: string): Promise<PluginHooks> {
  const hooks = locateHooks(directory)

  if (hooks.page !== undefined || !(await declaresHooks({directory}))) return hooks

  throw new Error(
    `${directory} declares hooks that inject on the host page, and no ${PAGE_HALF} was built for it, beside its definition or in its ${PUBLISHED_OUT_DIR}: add experimental({entry, outFile}) for it to this app's bundler config, so the build lifts them`,
  )
}

function childDirectories(directory: string): readonly string[] {
  if (!existsSync(directory)) return []

  return readdirSync(directory)
    .map((name) => join(directory, name))
    .filter((child) => statSync(child).isDirectory())
}

function sourcePluginDirectories(root: string): readonly string[] {
  return SOURCE_PLUGIN_DIRS.flatMap((name) => childDirectories(join(root, SOURCE_DIRECTORY, name)))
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

  if (directory !== undefined) return asBuiltin(locateHooks(directory))

  log.error({
    message: 'the app the widget mounts could not be read, so no hooks of a built-in reach the page',
    action: 'unplugin',
    root,
  })

  return {page: undefined, bundler: undefined}
}

async function resolvedHooks(plugins: ConcivConfig['plugins'], root: string): Promise<readonly PluginHooks[]> {
  const entries = (plugins ?? []).map((plugin) => (typeof plugin === 'string' ? plugin : plugin[0]))
  const configured = await Promise.all(entries.map((entry) => pluginHooks(entry, root)))
  const inApp = await Promise.all(sourcePluginDirectories(root).map((directory) => sourcePluginHooks(directory)))

  return [await builtinHooks(root), ...configured, ...inApp]
}

function firstOfEachFile(found: readonly Hooks[]): readonly Hooks[] {
  const taken = new Set<string>()
  const kept: Hooks[] = []

  for (const hooks of found) {
    if (taken.has(hooks.file)) continue
    taken.add(hooks.file)
    kept.push(hooks)
  }

  return kept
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
  return firstOfEachFile(byEnforce((await resolvedHooks(plugins, root)).map((hooks) => hooks.bundler)))
}

export async function pageHooksFiles(plugins: ConcivConfig['plugins'], root: string): Promise<readonly Hooks[]> {
  return withUniqueNames(firstOfEachFile(byEnforce((await resolvedHooks(plugins, root)).map((hooks) => hooks.page))))
}
