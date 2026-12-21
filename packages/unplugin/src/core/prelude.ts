import {existsSync, readFileSync} from 'node:fs'
import {mkdir, readdir, rm, writeFile} from 'node:fs/promises'
import {basename, dirname, isAbsolute, join, relative, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {log} from 'evlog'
import {resolvePackageJSON} from 'pkg-types'
import type {UnpluginOptions} from 'unplugin'
import type {ConcivConfig} from '@conciv/types/config-types'
import {isScriptModule} from './plugin-bundlers.js'

const HOOKS_NAME = 'runtime-entry.js'

const HOOKS_EXPORT = './runtime-entry'

const BUNDLER_NAME = 'bundler-hooks.js'

const BUNDLER_EXPORT = './bundler-hooks'

const HOOKS_DIR = 'dist'

const HOOKS_PACKAGE = '@conciv/hooks'

const HASHBANG = /^#![^\n]*\n?/u

const BLANK = /^\s+/u

const LINE_COMMENT = /^\/\/[^\n]*/u

const BLOCK_COMMENT = /^\/\*[\s\S]*?\*\//u

const DIRECTIVE = /^(['"])[^'"\n]*\1[^\S\n]*(?:;|(?=\n)|$)/u

const DECLARED_ENFORCE = /\benforce\s*:\s*(['"])(pre|post)\1/u

const HOOKS_MANIFEST = `${JSON.stringify(
  {name: HOOKS_PACKAGE, private: true, type: 'module', sideEffects: true, exports: {'./*': './*.js'}},
  null,
  2,
)}\n`

export {HOOKS_PACKAGE}

export function isAppModule(id: string, root: string): boolean {
  if (id.startsWith('\0')) return false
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

type Enforce = 'pre' | 'post'

type Hooks = {readonly file: string; readonly name: string; readonly enforce: Enforce | undefined}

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

function exported(value: unknown): string | undefined {
  if (typeof value === 'string') return value
  if (typeof value !== 'object' || value === null) return undefined
  const condition: unknown = Reflect.get(value, 'import') ?? Reflect.get(value, 'default')

  return typeof condition === 'string' ? condition : undefined
}

function declaredHalf(directory: string, kind: Kind): string | undefined {
  try {
    const manifest: unknown = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'))
    const exports: unknown = typeof manifest === 'object' && manifest !== null ? Reflect.get(manifest, 'exports') : null
    const declared =
      typeof exports === 'object' && exports !== null ? exported(Reflect.get(exports, kind.export)) : undefined

    return declared === undefined ? undefined : resolve(directory, declared)
  } catch {
    return undefined
  }
}

function halfSource(file: string): string {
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

  if (existsSync(file)) return {file, name: basename(directory), enforce: declaredEnforce(file)}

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

function builtinHalves(): Halves {
  try {
    const mount = fileURLToPath(import.meta.resolve('@conciv/app'))

    return halvesIn(dirname(dirname(mount)), '@conciv/app')
  } catch (error) {
    log.error({
      message: 'the app the widget mounts could not be read, so no hooks of a built-in reach the page',
      action: 'unplugin',
      error,
    })

    return {page: undefined, bundler: undefined}
  }
}

async function resolvedHalves(plugins: ConcivConfig['plugins'], root: string): Promise<readonly Halves[]> {
  const entries = (plugins ?? []).map((plugin) => (typeof plugin === 'string' ? plugin : plugin[0]))

  return [builtinHalves(), ...(await Promise.all(entries.map((entry) => pluginHalves(entry, root))))]
}

function byEnforce(halves: readonly (Hooks | undefined)[]): readonly Hooks[] {
  return halves
    .filter((half) => half !== undefined)
    .toSorted((one, other) => evaluatedAfter(one.enforce) - evaluatedAfter(other.enforce))
}

function stagedPath(root: string, specifier: string): string {
  return join(root, 'node_modules', `${specifier}.js`)
}

async function dropStale(directory: string, kept: readonly string[]): Promise<void> {
  const staged = await readdir(directory).catch(() => [])

  for (const file of staged)
    if (file.endsWith('.js') && !kept.includes(basename(file, '.js')))
      await rm(join(directory, file)).catch(() => undefined)
}

async function written(path: string, content: Buffer | string): Promise<void> {
  const already = existsSync(path) ? readFileSync(path) : undefined

  if (already !== undefined && already.equals(Buffer.from(content))) return

  await writeFile(path, content)
}

async function staged({file, name}: Hooks, root: string): Promise<string | undefined> {
  const directory = join(root, 'node_modules', HOOKS_PACKAGE)

  try {
    await mkdir(directory, {recursive: true})
    await written(join(directory, 'package.json'), HOOKS_MANIFEST)
    await written(join(directory, `${name}.js`), readFileSync(file))

    return `${HOOKS_PACKAGE}/${name}`
  } catch (error) {
    log.error({
      message: "a plugin's hooks could not be staged for the app, so they do not reach the page",
      action: 'unplugin',
      file,
      error,
    })

    return undefined
  }
}

export async function bundlerHalves(plugins: ConcivConfig['plugins'], root: string): Promise<readonly Hooks[]> {
  return byEnforce((await resolvedHalves(plugins, root)).map((halves) => halves.bundler))
}

export async function preludeSpecifiers(plugins: ConcivConfig['plugins'], root: string): Promise<readonly string[]> {
  const halves = byEnforce((await resolvedHalves(plugins, root)).map((half) => half.page))
  const specifiers = await Promise.all(halves.map((half) => staged(half, root)))
  const kept = specifiers.filter((specifier) => specifier !== undefined)

  await dropStale(
    join(root, 'node_modules', HOOKS_PACKAGE),
    kept.map((specifier) => basename(specifier)),
  )

  return kept
}

export function concivPrelude(plugins: ConcivConfig['plugins'], root: string): UnpluginOptions {
  const specifiers = preludeSpecifiers(plugins, root)
  const pruned = new Set<string>()
  const claims = (id: string) => isAppModule(id, root)
  const live = (specifier: string) => {
    if (existsSync(stagedPath(root, specifier))) return true
    if (!pruned.has(specifier)) {
      pruned.add(specifier)
      log.error({
        message: "a plugin's staged hooks are gone from node_modules, so they stop reaching the page",
        action: 'unplugin',
        specifier,
        file: stagedPath(root, specifier),
      })
    }

    return false
  }
  const transform = async (code: string, id: string) => {
    if (!claims(id)) return null
    const injected = addPrelude(code, (await specifiers).filter(live))

    return injected === code ? null : injected
  }

  const unwatched = join(root, 'node_modules', HOOKS_PACKAGE, '**')

  return {
    name: 'conciv:prelude',
    transformInclude: claims,
    transform,
    vite: {
      apply: 'serve',
      enforce: 'pre',
      transform,
      config: async () => ({
        optimizeDeps: {exclude: [...(await specifiers)]},
        server: {watch: {ignored: [unwatched]}},
      }),
    },
  }
}
