import {existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {isBuiltin} from 'node:module'
import path from 'node:path'
import {z} from 'zod'
import {build, type OutputChunk, type Plugin} from 'rolldown'
import solid from 'unplugin-solid/rolldown'
import {createUnplugin, type UnpluginInstance} from 'unplugin'
import {
  bundlerHooksSource,
  declaredId,
  declaresBundlerHook,
  hooksProblem,
  injectsOnPage,
  pageHooksSource,
  splitSetup,
} from './split/analyse.js'
import {engineWithoutHooks} from './split/compile.js'
import type {Lang} from './split/lang.js'
import {pluginSharedModules, pluginWindowModules} from '@conciv/types/plugin-modules'
import {bundlerArtefacts, publishedEnginePath, widgetPackage} from '@conciv/types/plugin-layout'

export interface ExperimentalOptions {
  readonly entry?: string
  readonly outFile?: string
}

const provided: readonly string[] = [...pluginSharedModules, ...pluginWindowModules]

const DEFAULT_ENTRY = 'src/plugin-experimental.tsx'

const MARKER = 'defineBundlerHook'

const DEFAULT_OUT_FILE = publishedEnginePath('bundle')

const HOOKS_MODULE = 'conciv:split-hooks'

const SETUP_MODULE = 'conciv:split-setup'

const HOOKS_QUERY = 'conciv-hooks'

const SETUP_QUERY = 'conciv-setup'

const SPLIT_SETUP = '__splitSetup'

const PAGE_HOOKS_ENTRY = '__conciv-page-hooks.tsx'

const BUNDLER_HOOKS_ENTRY = '__conciv-bundler-hooks.tsx'

const PROVIDED_RUNTIMES = /^(effect|solid-js|zod)([/]|$)/u

const CONCIV_RUNTIMES = /^@conciv\/(frontend-plugin-api|backend-plugin-api|client)([/]|$)/u

const HALF_OUTPUT = {
  format: 'es',
  codeSplitting: false,
  minifyInternalExports: true,
  minify: {mangle: true, compress: true, codegen: false},
  comments: {legal: false, annotation: true, jsdoc: false},
} as const

function readLang(file: string): Lang {
  const extension = path.extname(file)
  if (extension === '.tsx') return 'tsx'
  if (extension === '.jsx') return 'jsx'
  if (extension === '.ts' || extension === '.mts' || extension === '.cts') return 'ts'
  return 'js'
}

function readFile(id: string): string {
  const mark = id.indexOf('?')
  return mark === -1 ? id : id.slice(0, mark)
}

function readQuery(id: string): string {
  const mark = id.indexOf('?')
  return mark === -1 ? '' : id.slice(mark + 1)
}

function afterComma(code: string, end: number): number {
  const rest = code.slice(end)
  const spaces = rest.length - rest.trimStart().length

  return rest.trimStart().startsWith(',') ? end + spaces + 1 : end
}

function named(root: string, file: string): string {
  const relative = path.relative(root, file)

  return relative.startsWith('..') ? file : relative
}

function halfFile(outDir: string, artefact: keyof typeof bundlerArtefacts): string {
  return path.join(outDir, bundlerArtefacts[artefact])
}

function resolvedHere(source: string, id: string): boolean {
  return source === id || source.startsWith('.') || path.isAbsolute(source)
}

function chunksOf(output: readonly (OutputChunk | {readonly type: string})[]): readonly OutputChunk[] {
  return output.filter((part): part is OutputChunk => part.type === 'chunk')
}

interface HalfBuild {
  readonly root: string
  readonly entry: string
  readonly hooksFile: string
  readonly source: string
}

function pageHalfPlugin(half: HalfBuild, id: string): Plugin {
  const names = named(half.root, half.hooksFile)

  return {
    name: 'conciv-page-hooks',
    resolveId(source: string) {
      if (source === id) return id

      if (isBuiltin(source))
        this.error(
          `${source} cannot be part of ${names}: what hooks injects runs in the host page, where no node: module exists`,
        )

      if (PROVIDED_RUNTIMES.test(source))
        this.error(
          `${source} cannot be part of ${names}: the app provides one copy to every plugin, and a second copy in the host page's own graph is a second instance`,
        )

      if (CONCIV_RUNTIMES.test(source))
        this.error(`${source} cannot be part of ${names}: the host page loads it before conciv exists`)

      return undefined
    },
    load: (loaded: string) => (loaded === id ? half.source : undefined),
  }
}

async function buildPageHalf(half: HalfBuild): Promise<string> {
  const id = path.join(path.dirname(half.entry), PAGE_HOOKS_ENTRY)
  const output = await build({
    input: id,
    cwd: half.root,
    platform: 'browser',
    logLevel: 'warn',
    write: false,
    transform: {define: {'process.env.NODE_ENV': '"production"'}},
    plugins: [pageHalfPlugin(half, id)],
    output: {...HALF_OUTPUT, entryFileNames: path.basename(half.hooksFile)},
  })

  return chunksOf(output.output)[0]?.code ?? ''
}

async function buildBundlerHalf(half: HalfBuild): Promise<string> {
  const id = path.join(path.dirname(half.entry), BUNDLER_HOOKS_ENTRY)
  const output = await build({
    input: id,
    cwd: half.root,
    platform: 'node',
    logLevel: 'warn',
    write: false,
    external: (source: string) => !resolvedHere(source, id),
    plugins: [
      {
        name: 'conciv-bundler-hooks',
        resolveId: (asked: string) => (asked === id ? id : undefined),
        load: (loaded: string) => (loaded === id ? half.source : undefined),
      },
    ],
    output: {...HALF_OUTPUT, entryFileNames: path.basename(half.hooksFile)},
  })

  return chunksOf(output.output)[0]?.code ?? ''
}

function readSource(file: string): string | undefined {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return undefined
  }
}

const SPLIT_STUB = `the conciv app loads this plugin's setup through ${SPLIT_SETUP}`

const SPLIT_ENTRY = [
  `import definition from '${HOOKS_MODULE}'`,
  `export const ${SPLIT_SETUP} = () => import('${SETUP_MODULE}').then((chunk) => chunk.default.setup)`,
  `export default {...definition, setup: () => {throw new Error("${SPLIT_STUB}")}}`,
  '',
].join('\n')

function typesSource(outFile: string): string {
  const types = path.basename(outFile, '.cjs')

  return [
    `declare const definition: typeof import('./${types}.js', {with: {'resolution-mode': 'import'}}).default`,
    'export default definition',
    '',
  ].join('\n')
}

interface ManifestRecord {
  readonly file: string
  readonly isEntry?: true
  readonly imports?: readonly string[]
}

function chunkManifest(chunks: readonly OutputChunk[]): string {
  const names = new Set(chunks.map((chunk) => chunk.fileName))
  const records = chunks.map((chunk): readonly [string, ManifestRecord] => {
    const imports = chunk.imports.filter((name) => names.has(name))

    return [
      chunk.fileName,
      {
        file: chunk.fileName,
        ...(chunk.isEntry ? {isEntry: true} : {}),
        ...(imports.length === 0 ? {} : {imports}),
      },
    ]
  })

  return `${JSON.stringify(Object.fromEntries(records), undefined, 2)}\n`
}

interface BundleBuild {
  readonly root: string
  readonly entry: string
  readonly outFile: string
}

const INLINE_QUERY = 'inline'

const INLINE_CONDITIONS: readonly string[] = ['production', 'default', 'import', 'require', 'node']

const Exports = z.object({exports: z.unknown().optional()})

const Conditions = z.record(z.string(), z.unknown())

function packageName(file: string): {readonly name: string; readonly inside: string} {
  const parts = file.split('/')
  const depth = file.startsWith('@') ? 2 : 1

  return {name: parts.slice(0, depth).join('/'), inside: parts.slice(depth).join('/')}
}

function packageDirectory(name: string, root: string): string | undefined {
  for (let at = root; at !== path.dirname(at); at = path.dirname(at)) {
    const found = path.join(at, 'node_modules', name)

    if (existsSync(path.join(found, 'package.json'))) return found
  }

  return undefined
}

function exportedTarget(entry: unknown): string | undefined {
  if (typeof entry === 'string') return entry

  const conditions = Conditions.safeParse(entry)

  if (!conditions.success) return undefined

  for (const condition of INLINE_CONDITIONS) {
    const picked = exportedTarget(conditions.data[condition])

    if (picked !== undefined) return picked
  }

  const offered = Object.values(conditions.data)

  return offered.length === 1 ? exportedTarget(offered[0]) : undefined
}

function installedFile(target: {readonly name: string; readonly inside: string}, root: string): string | undefined {
  const directory = packageDirectory(target.name, root)
  const manifest = directory === undefined ? undefined : readSource(path.join(directory, 'package.json'))

  if (directory === undefined || manifest === undefined) return undefined

  const parsed = Exports.safeParse(parsedJson(manifest))
  const map = parsed.success ? Conditions.safeParse(parsed.data.exports) : undefined
  const picked = exportedTarget(map?.success === true ? map.data[`./${target.inside}`] : undefined)

  return picked === undefined ? undefined : path.resolve(directory, picked)
}

function parsedJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function inlineTarget(id: string, root: string): string | undefined {
  const file = readFile(id)

  if (path.isAbsolute(file)) return file

  const direct = packageName(file)

  try {
    return createRequire(path.join(root, 'package.json')).resolve(file)
  } catch {
    return installedFile(direct, root)
  }
}

function inlineCss(root: string): Plugin {
  return {
    name: 'conciv-inline-css',
    resolveId: (source: string, importer: string | undefined) =>
      readQuery(source) !== INLINE_QUERY
        ? undefined
        : readFile(source).startsWith('.')
          ? `${path.resolve(path.dirname(importer ?? root), readFile(source))}?${INLINE_QUERY}`
          : source,
    load(id: string) {
      if (readQuery(id) !== INLINE_QUERY) return undefined

      const target = inlineTarget(id, root)
      const text = target === undefined ? undefined : readSource(target)

      if (text === undefined) {
        this.error(
          `${readFile(id)} cannot be read as inline css: ${packageName(readFile(id)).name} offers no target for it that this build can resolve`,
        )

        return undefined
      }

      return {code: text, moduleType: 'text'}
    },
  }
}

function bundlePlugin(bundle: BundleBuild, splits: boolean): Plugin {
  return {
    name: 'conciv-experimental-split',
    transform(code: string, id: string) {
      if (readFile(id) !== bundle.entry) return undefined
      const query = readQuery(id)

      if (query === SETUP_QUERY) return undefined

      const setup = splits ? splitSetup(code, readLang(bundle.entry)) : undefined

      if (query !== HOOKS_QUERY) return setup === undefined ? undefined : {code: SPLIT_ENTRY, map: null}

      if (setup === undefined) this.error(`${bundle.entry} no longer declares the setup to split`)
      if (!code.slice(setup.start).startsWith('setup'))
        this.error(`the setup of ${bundle.entry} could not be read where it was parsed`)

      return {code: code.slice(0, setup.start) + code.slice(afterComma(code, setup.end)), map: null}
    },
    resolveId(source: string) {
      if (provided.includes(source) || isBuiltin(source)) return {id: source, external: true}

      if (/^(effect|solid-js|@conciv)\//.test(source))
        this.error(`${source} is not a module the conciv app provides to plugins: ${provided.join(', ')}`)

      return splitTarget(source, bundle.entry) ?? (splitQuery(source, bundle.entry) === undefined ? undefined : source)
    },
    load(id: string) {
      if (splitQuery(id, bundle.entry) === undefined) return undefined

      const code = readSource(bundle.entry)

      return code === undefined ? undefined : {code, moduleType: readLang(bundle.entry)}
    },
  }
}

function splitQuery(id: string, entry: string): string | undefined {
  const query = readQuery(id)

  if (query !== HOOKS_QUERY && query !== SETUP_QUERY) return undefined

  return readFile(id) === entry ? query : undefined
}

function splitTarget(source: string, entry: string): string | undefined {
  if (source === HOOKS_MODULE) return `${entry}?${HOOKS_QUERY}`

  return source === SETUP_MODULE ? `${entry}?${SETUP_QUERY}` : undefined
}

async function buildBundle(bundle: BundleBuild, splits: boolean): Promise<readonly OutputChunk[]> {
  const output = await build({
    input: bundle.entry,
    cwd: bundle.root,
    platform: 'browser',
    logLevel: 'warn',
    write: false,
    transform: {define: {'process.env.NODE_ENV': '"production"', 'import.meta': '{}'}},
    plugins: [solid(), inlineCss(bundle.root), bundlePlugin(bundle, splits)],
    output: {
      format: 'cjs',
      exports: 'named',
      minify: true,
      comments: {legal: false, annotation: true, jsdoc: false},
      entryFileNames: path.basename(bundle.outFile),
      chunkFileNames: (chunk: {readonly moduleIds: readonly string[]}) =>
        chunk.moduleIds.includes(`${bundle.entry}?${SETUP_QUERY}`)
          ? `${path.basename(bundle.outFile, path.extname(bundle.outFile))}-[hash]${path.extname(bundle.outFile)}`
          : `[name]-[hash]${path.extname(bundle.outFile)}`,
    },
  })

  return chunksOf(output.output)
}

interface Engine {
  readonly code: string
  readonly file: string
  readonly lifted: boolean
}

interface Halves {
  readonly page: string
  readonly inline: string
  readonly bundler: string
}

async function builtHalves(options: {
  readonly root: string
  readonly outDir: string
  readonly engine: Engine
}): Promise<Halves | undefined> {
  const {root, outDir} = options
  const {code, file: engine} = options.engine
  const lang = readLang(engine)
  const problem = hooksProblem(code, lang)

  if (problem !== undefined) throw new Error(`${engine}: ${problem}`)

  const bundler = bundlerHooksSource(code, lang)

  if (bundler === undefined || !injectsOnPage(code, lang)) return undefined

  const hooksFile = halfFile(outDir, 'pageHalf')
  const declared = declaredId(code, lang)

  if (declared.problem !== undefined) throw new Error(`${named(root, engine)} ${declared.problem}`)

  if (declared.id === undefined)
    throw new Error(
      `${engine} injects hooks into the host page, so ${named(root, hooksFile)} is keyed by the plugin's id, and the definition that declares those hooks declares none`,
    )

  const id = declared.id
  const page = pageHooksSource(code, {lang, id, exported: true})
  const inline = pageHooksSource(code, {lang, id})

  if (page === undefined || inline === undefined)
    throw new Error(
      `${named(root, engine)} declares hooks that inject on the host page, and the build could not lift them into ${named(root, hooksFile)}`,
    )

  const bundlerFile = halfFile(outDir, 'bundlerHalf')

  return {
    page: await buildPageHalf({root, entry: engine, hooksFile, source: page}),
    inline: await buildPageHalf({root, entry: engine, hooksFile: halfFile(outDir, 'pageHalfInline'), source: inline}),
    bundler: await buildBundlerHalf({root, entry: engine, hooksFile: bundlerFile, source: bundler}),
  }
}

function dropStaleHalves(outDir: string): void {
  for (const artefact of Object.keys(bundlerArtefacts) as (keyof typeof bundlerArtefacts)[])
    rmSync(halfFile(outDir, artefact), {force: true})
}

type Manifest = {
  readonly name?: string
  readonly conciv?: {readonly builtin?: boolean}
  readonly dependencies?: Record<string, string>
  readonly devDependencies?: Record<string, string>
}

const ManifestSchema = z.object({
  name: z.string().optional(),
  conciv: z.object({builtin: z.boolean().optional()}).loose().optional(),
  dependencies: z.record(z.string(), z.string()).optional(),
  devDependencies: z.record(z.string(), z.string()).optional(),
})

const DEFINITION_DIR = 'src'

function readManifest(file: string): Manifest | undefined {
  const text = readSource(file)

  if (text === undefined) return undefined

  const parsed = ManifestSchema.safeParse(parsedJson(text))

  return parsed.success ? parsed.data : undefined
}

function declaredDependencies(manifest: Manifest): readonly string[] {
  return [...Object.keys(manifest.dependencies ?? {}), ...Object.keys(manifest.devDependencies ?? {})]
}

function manifestOf(name: string, from: string): string | undefined {
  try {
    return createRequire(path.join(from, 'package.json')).resolve(`${name}/package.json`)
  } catch {
    return undefined
  }
}

function builtinRoots(cwd: string): readonly string[] {
  const manifest = readManifest(path.join(cwd, 'package.json'))

  if (manifest === undefined) return []

  return declaredDependencies(manifest).flatMap((name) => {
    const file = manifestOf(name, cwd)
    const found = file === undefined ? undefined : readManifest(file)

    return found?.conciv?.builtin === true && file !== undefined ? [path.dirname(file)] : []
  })
}

function twoDefinitions(one: string, other: string): string {
  const cwd = process.cwd()

  return `${named(cwd, one)} and ${named(cwd, other)} both declare a plugin's ${MARKER}, and a plugin has one engine definition`
}

function definitionsIn(directory: string): readonly Engine[] {
  if (!existsSync(directory)) return []

  return readdirSync(directory).flatMap((name): Engine[] => {
    const file = path.join(directory, name)
    const code = isScriptName(name) ? readSource(file) : undefined

    if (code === undefined || !code.includes(MARKER) || !declaresBundlerHook(code, readLang(file))) return []

    return [{code, file, lifted: false}]
  })
}

function oneDefinition(found: readonly Engine[]): Engine | undefined {
  const [first, second] = found

  if (first !== undefined && second !== undefined) throw new Error(twoDefinitions(first.file, second.file))

  return first
}

function definitionIn(directory: string): Engine | undefined {
  return oneDefinition(definitionsIn(directory))
}

function isScriptName(name: string): boolean {
  return ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'].includes(path.extname(name))
}

function isBuiltinPackage(cwd: string): boolean {
  return readManifest(path.join(cwd, 'package.json'))?.conciv?.builtin === true
}

function carriesTheBuiltins(cwd: string): boolean {
  return readManifest(path.join(cwd, 'package.json'))?.name === widgetPackage
}

function carriedBuiltin(cwd: string): Engine | undefined {
  if (!carriesTheBuiltins(cwd)) return undefined

  const roots = builtinRoots(cwd)
  const found = oneDefinition(roots.flatMap((root) => definitionsIn(path.join(root, DEFINITION_DIR))))

  if (found !== undefined) return found

  throw new Error(
    `${widgetPackage} carries the page halves of the built-in plugin, and no module under ${roots.map((root) => path.join(named(cwd, root), DEFINITION_DIR)).join(', ') || `the ${DEFINITION_DIR} of a dependency marked conciv.builtin`} declares a plugin's ${MARKER}`,
  )
}

function diskDefinition(entry: string): Engine | undefined {
  return carriedBuiltin(process.cwd()) ?? definitionIn(path.dirname(entry))
}

function writeArtefact(file: string, source: string): void {
  mkdirSync(path.dirname(file), {recursive: true})
  writeFileSync(file, source)
}

function writePageHalves(outDir: string, halves: Halves): void {
  writeArtefact(halfFile(outDir, 'pageHalf'), halves.page)
  writeArtefact(halfFile(outDir, 'pageHalfInline'), halves.inline)
}

function writeHalves(outDir: string, halves: Halves): void {
  writePageHalves(outDir, halves)
  writeArtefact(halfFile(outDir, 'bundlerHalf'), halves.bundler)
}

function writeBundle(chunks: readonly OutputChunk[], outFile: string): void {
  const outDir = path.dirname(outFile)

  for (const chunk of chunks) writeArtefact(path.join(outDir, chunk.fileName), chunk.code)

  writeArtefact(`${outFile}.manifest.json`, chunkManifest(chunks))
  writeArtefact(path.join(outDir, `${path.basename(outFile, '.cjs')}.d.cts`), typesSource(outFile))
}

interface Emission {
  readonly entry: string
  readonly outFile: string
}

function emissionRoot(emission: Emission, engine: Engine | undefined): string {
  return path.resolve(path.dirname(engine?.file ?? emission.entry), '..')
}

async function emitHalves(emission: Emission, engine: Engine | undefined): Promise<void> {
  const cwd = process.cwd()
  const outDir = path.dirname(emission.outFile)
  const carried = isBuiltinPackage(cwd)
  const root = emissionRoot(emission, engine)
  const halves = engine === undefined || carried ? undefined : await builtHalves({root, outDir, engine})

  if (halves === undefined) {
    if (!carried) dropStaleHalves(outDir)
  } else if (carriesTheBuiltins(cwd)) writePageHalves(outDir, halves)
  else writeHalves(outDir, halves)
}

async function emitArtefacts(emission: Emission, engine: Engine | undefined): Promise<void> {
  const {entry, outFile} = emission

  await emitHalves(emission, engine)

  if (readSource(entry) === undefined) return

  const root = emissionRoot(emission, engine)

  writeBundle(await buildBundle({root, entry, outFile}, engine?.lifted === true), outFile)
}

const EXPERIMENTAL_EXPORT = './plugin-experimental'

type GeneratedExports = Record<string, unknown>

type ExportsContext = Record<string, unknown>

type CustomExports =
  | GeneratedExports
  | ((exports: GeneratedExports, context: ExportsContext) => GeneratedExports | Promise<GeneratedExports>)

export interface ExportsHost {
  readonly exports?: boolean | {readonly customExports?: CustomExports}
}

function exportedBundle(outFile: string): GeneratedExports {
  const bundle = `./${path.relative(process.cwd(), outFile).split(path.sep).join('/')}`

  return {[EXPERIMENTAL_EXPORT]: {types: `${bundle.slice(0, -path.extname(bundle).length)}.d.cts`, default: bundle}}
}

function contributedExports(existing: CustomExports | undefined, added: GeneratedExports): CustomExports {
  if (typeof existing !== 'function') return {...added, ...existing}

  return async (exports: GeneratedExports, context: ExportsContext) => ({
    ...added,
    ...(await existing(exports, context)),
  })
}

function exportsConfig(config: ExportsHost, outFile: string) {
  if (config.exports === undefined || config.exports === false) return undefined

  const current = config.exports === true ? {} : config.exports

  return {exports: {...current, customExports: contributedExports(current.customExports, exportedBundle(outFile))}}
}

/**
 * Contributes this plugin's `./plugin-experimental` export to a tsdown build that generates its package exports, so the
 * bundle the plugin emits is reachable by its published subpath and no config writes the entry by hand. A build that
 * generates no exports, or a plugin with no browser entry, contributes nothing.
 *
 * @param options - The same options the build plugin takes.
 * @returns The tsdown plugin that adds the export.
 */
export function experimentalExports(options: ExperimentalOptions = {}) {
  const entry = path.resolve(process.cwd(), options.entry ?? DEFAULT_ENTRY)
  const outFile = path.resolve(process.cwd(), options.outFile ?? DEFAULT_OUT_FILE)

  return {
    name: 'conciv-experimental-exports',
    tsdownConfig: (config: ExportsHost) =>
      readSource(entry) === undefined ? undefined : exportsConfig(config, outFile),
  }
}

/**
 * Builds a conciv plugin, as one plugin for whichever bundler the author already builds with. Added to that build and
 * given nothing else, it lifts the `hooks` declaration out of the engine entry, so the engine bundle carries neither
 * the declaration nor the browser code only it reached, and emits everything the declaration and the browser entry
 * imply: the `./plugin-experimental` bundle the app loads over its engine socket, one chunk per dynamic `import()` with
 * the manifest the app's loader reads beside it, the types for that bundle, and the three halves a `hooks` declaration
 * produces - the file the host page's own bundler loads, the copy inlined into a host entry, and the file that runs
 * inside the bundler. The author writes no packaging: the format, the chunk names and the modules the app provides are
 * this plugin's business, not theirs.
 *
 * The engine entry is the module the host bundler hands to `transform` that declares a `defineBundlerHook` call on its
 * definition, so an author names that entry only to their own bundler and never here; a module that merely imports or
 * mentions `defineBundlerHook` declares nothing and is not it, and two modules that both declare one fail the build
 * naming both, because a plugin has one engine definition.
 *
 * Every artefact is written beside the `outFile`, by this plugin, and never handed to the host build's output: a
 * plugin added to an app's own build puts its bundle, manifest, types and halves where the engine resolves them and
 * leaves the app's output exactly as it was, so an app needs no second config to build the plugins it carries.
 *
 * A definition that declares `hooks` is split: the bundle's entry keeps the declarations and exports `__splitSetup`,
 * which the app awaits to get the real `setup` out of its own chunk, so the declarations load without the setup's code.
 * The app provides one copy of Effect, Solid, zod and the plugin APIs, so those stay external and another module of
 * them fails the build; a `node:` module reaching the page half fails it too, because what hooks injects runs in the
 * host page.
 *
 * @param options - The plugin's root, its engine entry, its browser entry and the bundle to write, each with a
 *   convention default.
 * @returns The plugin, for every bundler unplugin serves.
 *
 * @example
 * ```ts
 * // tsdown.config.ts
 * export default defineConfig({entry: ['src/index.ts'], plugins: [experimental.rolldown()]})
 * ```
 */
export const experimental: UnpluginInstance<ExperimentalOptions | undefined> = createUnplugin<
  ExperimentalOptions | undefined
>((options = {}) => {
  const entry = path.resolve(process.cwd(), options.entry ?? DEFAULT_ENTRY)
  const outFile = path.resolve(process.cwd(), options.outFile ?? DEFAULT_OUT_FILE)
  const found: {engine: Engine | undefined} = {engine: undefined}

  return {
    name: 'conciv-experimental',
    enforce: 'pre',
    transform(code: string, id: string) {
      if (!code.includes(MARKER)) return undefined

      const file = path.resolve(readFile(id))
      const lang = readLang(file)

      if (!declaresBundlerHook(code, lang)) return undefined

      const already = found.engine

      if (already !== undefined && already.file !== file) this.error(twoDefinitions(already.file, file))

      found.engine = {code, file, lifted: true}

      const lifted = engineWithoutHooks({code, lang})

      return lifted === undefined ? undefined : {code: lifted, map: null}
    },
    buildStart: () => emitHalves({entry, outFile}, diskDefinition(entry)),
    buildEnd: () => emitArtefacts({entry, outFile}, found.engine ?? diskDefinition(entry)),
    vite: {
      configureServer: () => emitArtefacts({entry, outFile}, diskDefinition(entry)),
    },
  }
})
