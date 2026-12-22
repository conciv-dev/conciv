import {existsSync, readFileSync} from 'node:fs'
import {basename, dirname, isAbsolute, join, relative, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {log} from 'evlog'
import {resolvePackageJSON} from 'pkg-types'
import type {UnpluginContextMeta, UnpluginOptions} from 'unplugin'
import {z} from 'zod'
import type {ConcivConfig} from '@conciv/types/config-types'
import {isScriptModule} from './plugin-bundlers.js'

const HOOKS_NAME = 'runtime-entry.js'

const HOOKS_EXPORT = './runtime-entry'

const BUNDLER_NAME = 'bundler-hooks.js'

const BUNDLER_EXPORT = './bundler-hooks'

const HOOKS_DIR = 'dist'

const WIDGET_PACKAGE = '@conciv/app'

const HOST_PACKAGE = '@conciv/it'

const HOOKS_PREFIX = 'conciv-hooks/'

const VIRTUAL_PREFIX = `virtual:${HOOKS_PREFIX}`

const RESOLVED_PREFIX = `\0${VIRTUAL_PREFIX}`

const HASHBANG = /^#![^\n]*\n?/u

const BLANK = /^\s+/u

const LINE_COMMENT = /^\/\/[^\n]*/u

const BLOCK_COMMENT = /^\/\*[\s\S]*?\*\//u

const DIRECTIVE = /^(['"])[^'"\n]*\1[^\S\n]*(?:;|(?=\n)|$)/u

const DECLARED_ENFORCE = /\benforce\s*:\s*(['"])(pre|post)\1/u

export function hooksAliasId(name: string): string {
  return `${HOOKS_PREFIX}${name}`
}

export function isAppModule(id: string, root: string): boolean {
  if (id.startsWith('\0') || id.startsWith(VIRTUAL_PREFIX)) return false
  const path = id.split(/[?#]/u)[0] ?? ''
  if (!isScriptModule(path) || path.includes('node_modules')) return false
  return !relative(root, path).startsWith('..')
}

function skipped(rest: string): number {
  return (
    BLANK.exec(rest)?.[0].length ?? LINE_COMMENT.exec(rest)?.[0].length ?? BLOCK_COMMENT.exec(rest)?.[0].length ?? 0
  )
}

function prologueEnd(code: string): number {
  let end = HASHBANG.exec(code)?.[0].length ?? 0
  let at = end

  for (;;) {
    const skip = skipped(code.slice(at))

    if (skip > 0) {
      at += skip
      continue
    }

    const directive = DIRECTIVE.exec(code.slice(at))?.[0]

    if (directive === undefined) return end

    at += directive.length
    end = at
  }
}

export function withRuntimeImport(code: string, specifier: string): string {
  const line = `import ${JSON.stringify(specifier)}\n`
  const end = prologueEnd(code)
  const head = code.slice(0, end)
  const rest = code.slice(end)
  const body = rest.startsWith('\n') ? rest.slice(1) : rest

  if (body.startsWith(line)) return code

  if (head === '') return `${line}${body}`

  return head.endsWith('\n') ? `${head}${line}${body}` : `${head}\n${line}${body}`
}

export function addPrelude(code: string, specifiers: readonly string[]): string {
  return specifiers.toReversed().reduce(withRuntimeImport, code)
}

export function inlineHalfPath(file: string): string {
  return join(dirname(file), `${basename(file, '.js')}.inline.js`)
}

export function asInlineBlock(source: string): string {
  if (source === '') return ''

  return ['{', 'const runConcivHooks = () => {', source.trimEnd(), '}', 'runConcivHooks()', '}', ''].join('\n')
}

export function withInlinedSource(code: string, source: string): string {
  if (source === '') return code

  const text = source.endsWith('\n') ? source : `${source}\n`
  const end = prologueEnd(code)
  const head = code.slice(0, end)
  const rest = code.slice(end)
  const body = rest.startsWith('\n') ? rest.slice(1) : rest

  if (body.startsWith(text)) return code

  if (head === '') return `${text}${body}`

  return head.endsWith('\n') ? `${head}${text}${body}` : `${head}\n${text}${body}`
}

type Enforce = 'pre' | 'post'

type Hooks = {
  readonly file: string
  readonly name: string
  readonly enforce: Enforce | undefined
  readonly builtin: boolean
}

type Kind = {readonly file: string; readonly export: string}

type Halves = {readonly page: Hooks | undefined; readonly bundler: Hooks | undefined}

const PAGE_HALF: Kind = {file: HOOKS_NAME, export: HOOKS_EXPORT}

const BUNDLER_HALF: Kind = {file: BUNDLER_NAME, export: BUNDLER_EXPORT}

type Unreadable = {readonly declared: string}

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

function declaredHalf(directory: string, kind: Kind): string | undefined {
  try {
    const manifest = Manifest.safeParse(JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8')))
    const declared = manifest.success ? exported(manifest.data.exports?.[kind.export]) : undefined

    return declared === undefined ? undefined : resolve(directory, declared)
  } catch {
    return undefined
  }
}

export function halfSource(file: string): string {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return ''
  }
}

function declaredEnforce(file: string): Enforce | undefined {
  const declared = DECLARED_ENFORCE.exec(halfSource(file))?.[2]

  return declared === 'pre' || declared === 'post' ? declared : undefined
}

function evaluatedAfter(enforce: Enforce | undefined): number {
  if (enforce === 'pre') return 0

  return enforce === 'post' ? 2 : 1
}

function halfIn(directory: string, kind: Kind): Hooks | Unreadable | undefined {
  const declared = declaredHalf(directory, kind)
  const file = declared ?? join(directory, HOOKS_DIR, kind.file)

  if (existsSync(file)) return {file, name: basename(directory), enforce: declaredEnforce(file), builtin: false}

  return declared === undefined ? undefined : {declared: file}
}

function halvesIn(directory: string, entry: string): Halves {
  const page = readable(halfIn(directory, PAGE_HALF), entry)
  const bundler = readable(halfIn(directory, BUNDLER_HALF), entry)

  return {page, bundler: bundler === undefined ? undefined : {...bundler, enforce: page?.enforce}}
}

function isUnreadable(found: Hooks | Unreadable | undefined): found is Unreadable {
  return found !== undefined && 'declared' in found
}

function readable(found: Hooks | Unreadable | undefined, entry: string): Hooks | undefined {
  if (!isUnreadable(found)) return found

  log.error({
    message: "a plugin's manifest declares its hooks over a file that cannot be read, so they do not reach the page",
    action: 'unplugin',
    entry,
    export: HOOKS_EXPORT,
    file: found.declared,
  })

  return undefined
}

async function pluginDirectory(entry: string, root: string): Promise<string | undefined> {
  const path = entryPath(entry, root)

  if (isPathEntry(entry)) return path

  try {
    return dirname(await resolvePackageJSON(path, {url: root}))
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

async function pluginHalves(entry: string, root: string): Promise<Halves> {
  const directory = await pluginDirectory(entry, root)

  return directory === undefined ? {page: undefined, bundler: undefined} : halvesIn(directory, entry)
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

function asBuiltin({page, bundler}: Halves): Halves {
  return {
    page: page === undefined ? undefined : {...page, builtin: true},
    bundler: bundler === undefined ? undefined : {...bundler, builtin: true},
  }
}

async function builtinHalves(root: string): Promise<Halves> {
  const directory = await widgetDirectory(root)

  if (directory !== undefined) return asBuiltin(halvesIn(directory, WIDGET_PACKAGE))

  log.error({
    message: 'the app the widget mounts could not be read, so no hooks of a built-in reach the page',
    action: 'unplugin',
    root,
  })

  return {page: undefined, bundler: undefined}
}

async function resolvedHalves(plugins: ConcivConfig['plugins'], root: string): Promise<readonly Halves[]> {
  const entries = (plugins ?? []).map((plugin) => (typeof plugin === 'string' ? plugin : plugin[0]))

  return [await builtinHalves(root), ...(await Promise.all(entries.map((entry) => pluginHalves(entry, root))))]
}

function byEnforce(halves: readonly (Hooks | undefined)[]): readonly Hooks[] {
  return halves
    .filter((half) => half !== undefined)
    .toSorted((one, other) => evaluatedAfter(one.enforce) - evaluatedAfter(other.enforce))
}

function withUniqueNames(halves: readonly Hooks[]): readonly Hooks[] {
  const taken = new Map<string, number>()

  return halves.map((half) => {
    const used = taken.get(half.name) ?? 0
    taken.set(half.name, used + 1)

    return used === 0 ? half : {...half, name: `${half.name}-${used + 1}`}
  })
}

export async function bundlerHalves(plugins: ConcivConfig['plugins'], root: string): Promise<readonly Hooks[]> {
  return byEnforce((await resolvedHalves(plugins, root)).map((halves) => halves.bundler))
}

export async function pageHalves(plugins: ConcivConfig['plugins'], root: string): Promise<readonly Hooks[]> {
  return withUniqueNames(byEnforce((await resolvedHalves(plugins, root)).map((halves) => halves.page)))
}

function servedSource(file: string): string {
  const source = halfSource(file)

  if (source === '') {
    log.error({
      message: "a plugin's hooks could not be read when the page asked for them, so they do not reach it",
      action: 'unplugin',
      file,
    })
  }

  return source
}

const SCHEMELESS_FRAMEWORKS: readonly string[] = ['webpack', 'rspack']

export function concivPrelude(
  plugins: ConcivConfig['plugins'],
  root: string,
  framework: UnpluginContextMeta['framework'],
): UnpluginOptions {
  const halves = pageHalves(plugins, root)
  const claims = (id: string) => isAppModule(id, root)
  const named = async (id: string, prefix: string) => {
    if (!id.startsWith(prefix)) return undefined

    const name = id.slice(prefix.length)

    return (await halves).find((half) => half.name === name)
  }
  const specifier = (half: Hooks) =>
    SCHEMELESS_FRAMEWORKS.includes(framework) ? half.file : `${VIRTUAL_PREFIX}${half.name}`
  const transform = async (code: string, id: string) => {
    if (!claims(id)) return null
    const injected = addPrelude(code, (await halves).map(specifier))

    return injected === code ? null : injected
  }
  const resolveId = async (id: string) =>
    (await named(id, VIRTUAL_PREFIX)) === undefined ? null : `${RESOLVED_PREFIX}${id.slice(VIRTUAL_PREFIX.length)}`
  const load = async (id: string) => {
    const half = await named(id, RESOLVED_PREFIX)

    return half === undefined ? null : servedSource(half.file)
  }

  return {
    name: 'conciv:prelude',
    transformInclude: claims,
    loadInclude: (id: string) => id.startsWith(RESOLVED_PREFIX),
    transform,
    resolveId,
    load,
    vite: {apply: 'serve', enforce: 'pre', transform, resolveId, load},
  }
}
