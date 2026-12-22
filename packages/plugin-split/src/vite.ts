import {readdirSync, readFileSync, rmSync} from 'node:fs'
import {isBuiltin} from 'node:module'
import path from 'node:path'
import {build, type Environment, type Plugin} from 'vite'
import solid from 'vite-plugin-solid'
import {
  bundlerHooksSource,
  declaredId,
  hooksProblem,
  injectsOnPage,
  pageHooksSource,
  splitSetup,
  type Lang,
} from './analyse.js'
import {pluginSharedModules, pluginWindowModules} from './modules.js'

export interface ExperimentalOptions {
  readonly entry?: string
  readonly outFile?: string
}

const provided: readonly string[] = [...pluginSharedModules, ...pluginWindowModules]

const DEFAULT_ENTRY = 'src/plugin-experimental.tsx'

const HOOKS_QUERY = 'conciv-hooks'

const SETUP_QUERY = 'conciv-setup'

const SPLIT_SETUP = '__splitSetup'

const DEFAULT_HOOKS_FILE = 'dist/runtime-entry.js'

const DEFAULT_BUNDLER_FILE = 'dist/bundler-hooks.js'

const PAGE_HOOKS_ENTRY = '__conciv-page-hooks.tsx'

const BUNDLER_HOOKS_ENTRY = '__conciv-bundler-hooks.tsx'

const REFUSED_MODULES = /^(effect|solid-js|zod|@conciv)([/]|$)/u

function readLang(file: string): Lang {
  const extension = path.extname(file)
  if (extension === '.tsx') return 'tsx'
  if (extension === '.jsx') return 'jsx'
  if (extension === '.ts' || extension === '.mts' || extension === '.cts') return 'ts'
  return 'js'
}

function sourceFiles(directory: string): readonly string[] {
  const entries = readdirSync(directory, {recursive: true, withFileTypes: true})

  return entries
    .filter((entry) => entry.isFile() && /\.[cm]?[jt]sx?$/u.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name))
}

function engineIds(root: string, entry: string): {readonly ids: readonly string[]; readonly problem?: string} {
  const directory = path.dirname(entry)
  const found = sourceFiles(directory)
    .filter((file) => file !== entry)
    .map((file) => ({file, declared: declaredId(readFileSync(file, 'utf8'), readLang(file))}))
  const unread = found.find((one) => one.declared.problem !== undefined)

  if (unread !== undefined) return {ids: [], problem: `${named(root, unread.file)} ${unread.declared.problem ?? ''}`}

  return {ids: [...new Set(found.map((one) => one.declared.id).filter((id) => id !== undefined))].toSorted()}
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

function inlineHooksFile(hooksFile: string): string {
  return path.join(path.dirname(hooksFile), `${path.basename(hooksFile, '.js')}.inline.js`)
}

async function buildPageHooks(root: string, entry: string, hooksFile: string, source: string): Promise<void> {
  const id = path.join(path.dirname(entry), PAGE_HOOKS_ENTRY)
  const names = named(root, hooksFile)

  await build({
    configFile: false,
    root,
    logLevel: 'warn',
    define: {'process.env.NODE_ENV': '"production"'},
    build: {
      outDir: path.dirname(hooksFile),
      emptyOutDir: false,
      lib: {entry: id, formats: ['es'], fileName: () => path.basename(hooksFile)},
      rolldownOptions: {output: {codeSplitting: false}},
    },
    plugins: [
      {
        name: 'conciv-page-hooks',
        enforce: 'pre',
        resolveId(source: string) {
          if (source === id) return id

          if (isBuiltin(source))
            this.error(
              `${source} cannot be part of ${names}: what hooks injects runs in the host page, where no node: module exists`,
            )

          if (REFUSED_MODULES.test(source))
            this.error(`${source} cannot be part of ${names}: the host page loads it before conciv exists`)
        },
        load: (loaded: string) => (loaded === id ? source : undefined),
      },
    ],
  })
}

export interface PageHooksOptions {
  readonly root: string
  readonly entry: string
  readonly outFile?: string
}

/**
 * Emits the half of a plugin that the host page's own bundler loads, from the definition's `hooks` declaration, for a
 * plugin whose browser part has no `experimental()` build of its own because the widget carries it. It is the same
 * emitter `experimental()` runs: the declarations and every function the declaration hands to `ctx.inject`, with only
 * the bindings those reach, keyed by the id the plugin's engine part declares.
 *
 * @param options - The plugin's root, the source its definition lives in, and the file to write.
 * @returns Nothing, once the file is written; a definition that injects nothing writes none.
 *
 * @example
 * ```ts
 * await emitPageHooks({root: import.meta.dirname, entry: 'src/renderer.tsx'})
 * ```
 */
async function emitPageHooks(options: PageHooksOptions): Promise<void> {
  const entry = path.resolve(options.root, options.entry)
  const hooksFile = path.resolve(options.root, options.outFile ?? DEFAULT_HOOKS_FILE)
  const lang = readLang(entry)
  const code = readFileSync(entry, 'utf8')
  const problem = hooksProblem(code, lang)

  if (problem !== undefined) throw new Error(`${entry}: ${problem}`)

  if (!injectsOnPage(code, lang)) {
    rmSync(hooksFile, {force: true})

    return void rmSync(inlineHooksFile(hooksFile), {force: true})
  }

  const {ids, problem: unread} = engineIds(options.root, entry)

  if (unread !== undefined) throw new Error(unread)

  if (ids.length !== 1)
    throw new Error(
      `${entry} injects hooks into the host page, so ${named(options.root, hooksFile)} is keyed by the id the plugin's engine part declares, and ${
        ids.length === 0 ? 'no source beside it declares one' : `these declare one: ${ids.join(', ')}`
      }`,
    )

  const id = ids[0] ?? ''
  const source = pageHooksSource(code, lang, id, true)
  const inline = pageHooksSource(code, lang, id, false)
  const inlineFile = inlineHooksFile(hooksFile)

  if (source === undefined || inline === undefined) {
    rmSync(hooksFile, {force: true})

    return void rmSync(inlineFile, {force: true})
  }

  await buildPageHooks(options.root, entry, hooksFile, source)
  await buildPageHooks(options.root, entry, inlineFile, inline)
}

export interface PageHooksPlugin {
  readonly name: string
  readonly closeBundle: () => Promise<void>
}

/**
 * A build plugin that emits the halves of a plugin's page hooks once the bundle it is given closes. It is the emitter
 * `experimental()` runs, for a package whose browser part is built by rolldown rather than by Vite: the declarations
 * and every function the definition hands to `ctx.inject`, with only the bindings those reach, keyed by the id the
 * plugin's engine part declares.
 *
 * @param options - The plugin's root, the source its definition lives in, and the file to write.
 * @returns A plugin for a rolldown or Vite build; a definition that injects nothing writes no file.
 *
 * @example
 * ```ts
 * export default defineConfig({plugins: [pageHooks({root: import.meta.dirname, entry: 'src/renderer.tsx'})]})
 * ```
 */
export function pageHooks(options: PageHooksOptions): PageHooksPlugin {
  return {
    name: 'conciv-page-hooks-emit',
    closeBundle: () => emitPageHooks(options),
  }
}

async function buildBundlerHooks(root: string, entry: string, hooksFile: string, source: string): Promise<void> {
  const id = path.join(path.dirname(entry), BUNDLER_HOOKS_ENTRY)

  await build({
    configFile: false,
    root,
    logLevel: 'warn',
    build: {
      outDir: path.dirname(hooksFile),
      emptyOutDir: false,
      ssr: id,
      lib: {entry: id, formats: ['es'], fileName: () => path.basename(hooksFile)},
      rolldownOptions: {output: {codeSplitting: false, entryFileNames: path.basename(hooksFile)}},
    },
    plugins: [
      {
        name: 'conciv-bundler-hooks',
        enforce: 'pre',
        resolveId: (asked: string) => (asked === id ? id : undefined),
        load: (loaded: string) => (loaded === id ? source : undefined),
      },
    ],
  })
}

function splitEntry(file: string): string {
  const hooks = JSON.stringify(`${file}?${HOOKS_QUERY}`)
  const setup = JSON.stringify(`${file}?${SETUP_QUERY}`)
  const stub = JSON.stringify(`the conciv app loads this plugin's setup through ${SPLIT_SETUP}`)

  return [
    `import definition from ${hooks}`,
    `export const ${SPLIT_SETUP} = () => import(${setup}).then((chunk) => chunk.default.setup)`,
    `export default {...definition, setup: () => {throw new Error(${stub})}}`,
    '',
  ].join('\n')
}

/**
 * Builds a plugin's `./plugin-experimental` bundle with Vite: compiles Solid JSX, writes a CommonJS entry plus one
 * chunk per dynamic `import()`, which the app loads on demand over its engine socket, with Vite's manifest beside the
 * entry, and keeps the modules the app provides external, with Node built-ins. Another module of Effect, Solid or
 * conciv fails the build: the app does not provide it, and a bundled copy would not share the app's instance. The app
 * evaluates the bundle as a function body with no module URL, so `import.meta` is an empty object. It configures only
 * Vite's `client` environment, so a build that also has a server environment (the plugin's engine part) keeps it as is.
 *
 * A definition that declares `hooks` with `defineBundlerHook` is split: the entry keeps the declarations and exports
 * `__splitSetup`, which the app awaits to get the real `setup` out of its own chunk, so the declarations load without
 * the setup's code. The same source also emits the half the host page's own bundler serves, in a build of its own:
 * `enforce`, every function the declaration hands to `ctx.inject` and only what those reach, bundled into one file
 * with no import left in it, because the engine serves it as the body of one virtual module and a chunk specifier the
 * app cannot resolve takes the whole page down. A `node:` module reaching that half fails the build. It calls the
 * injected functions guarded and records the call under `id` on the page, so the app reports what it caught and does
 * not call them a second time. The declaration itself is emitted a third time, as the half that runs inside the
 * bundler, where its `transform`, `resolveId` and `load` may read files. The author writes one file and declares
 * nothing for it; `id` is the plugin's engine id, read off the `Plugin.define` a source beside the entry imports from
 * `@conciv/backend-plugin-api`, and a declaration whose shape the build cannot lift truthfully fails the build instead
 * of emitting something untrue. A build that no longer declares `hooks` deletes both halves it wrote before.
 *
 * @param options - The entry and the bundle to write.
 * @returns The Vite plugins.
 *
 * @example
 * ```ts
 * // vite.config.ts
 * export default defineConfig({ plugins: [experimental()] })
 * ```
 */
export function experimental(options: ExperimentalOptions = {}): Plugin[] {
  const outFile = options.outFile ?? 'dist/plugin-experimental.cjs'
  const inClient = (environment: Pick<Environment, 'name'>): boolean => environment.name === 'client'
  const hooksFile = DEFAULT_HOOKS_FILE
  const bundlerFile = DEFAULT_BUNDLER_FILE
  const resolved = {entry: options.entry ?? DEFAULT_ENTRY, root: process.cwd(), source: ''}

  return [
    {...solid(), apply: 'build', applyToEnvironment: inClient},
    {
      name: 'conciv-experimental',
      apply: 'build',
      enforce: 'pre',
      applyToEnvironment: inClient,
      configResolved: (config) => {
        resolved.entry = path.resolve(config.root, options.entry ?? DEFAULT_ENTRY)
        resolved.root = config.root
      },
      configEnvironment: (name) => {
        if (name !== 'client') return
        return {
          define: {'process.env.NODE_ENV': '"production"'},
          build: {
            outDir: path.dirname(outFile),
            emptyOutDir: false,
            manifest: `${path.basename(outFile)}.manifest.json`,
            lib: {
              entry: options.entry ?? DEFAULT_ENTRY,
              formats: ['cjs'],
              fileName: () => path.basename(outFile),
            },
            rolldownOptions: {
              transform: {define: {'import.meta': '{}'}},
              output: {exports: 'named', chunkFileNames: '[name]-[hash].cjs'},
            },
          },
        }
      },
      generateBundle() {
        const types = path.basename(outFile, '.cjs')
        this.emitFile({
          type: 'asset',
          fileName: `${types}.d.cts`,
          source: `declare const definition: typeof import('./${types}.js', {with: {'resolution-mode': 'import'}}).default\nexport default definition\n`,
        })
      },
      transform(code, id) {
        if (readFile(id) !== resolved.entry) return
        const query = readQuery(id)

        if (query === SETUP_QUERY) return

        const problem = hooksProblem(code, readLang(resolved.entry))

        if (problem !== undefined) this.error(`${resolved.entry}: ${problem}`)

        const setup = splitSetup(code, readLang(resolved.entry))

        if (query !== HOOKS_QUERY) {
          resolved.source = code

          return setup === undefined ? undefined : {code: splitEntry(resolved.entry), map: null}
        }
        if (setup === undefined) this.error(`${resolved.entry} no longer declares the setup to split`)
        if (!code.slice(setup.start).startsWith('setup'))
          this.error(`the setup of ${resolved.entry} could not be read where it was parsed`)

        return {code: code.slice(0, setup.start) + code.slice(afterComma(code, setup.end)), map: null}
      },
      async closeBundle() {
        const lang = readLang(resolved.entry)

        if (resolved.source === '') return

        const bundler = bundlerHooksSource(resolved.source, lang)

        if (bundler === undefined) {
          const page = path.resolve(resolved.root, hooksFile)

          rmSync(page, {force: true})
          rmSync(inlineHooksFile(page), {force: true})
          rmSync(path.resolve(resolved.root, bundlerFile), {force: true})

          return
        }

        await emitPageHooks({root: resolved.root, entry: resolved.entry, outFile: hooksFile})

        await buildBundlerHooks(resolved.root, resolved.entry, path.resolve(resolved.root, bundlerFile), bundler)
      },
      resolveId(source) {
        if (provided.includes(source) || isBuiltin(source)) return {id: source, external: true}

        if (/^(effect|solid-js|@conciv)\//.test(source))
          this.error(`${source} is not a module the conciv app provides to plugins: ${provided.join(', ')}`)
      },
    },
  ]
}
