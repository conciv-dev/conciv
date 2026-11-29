import {isBuiltin} from 'node:module'
import path from 'node:path'
import {build, type Environment, type Plugin, type Rolldown} from 'vite'
import solid from 'vite-plugin-solid'
import {pluginSharedModules, pluginWindowModules} from './modules.js'

export interface ExperimentalOptions {
  readonly entry?: string
  readonly outFile?: string
}

const provided: readonly string[] = [...pluginSharedModules, ...pluginWindowModules]

export interface ExperimentalBuild {
  readonly code: string
  readonly chunks: readonly {readonly file: string; readonly code: string; readonly imports: readonly string[]}[]
  readonly start: readonly string[]
}

/**
 * Builds a local plugin's browser part in memory with the same plugins as {@link experimental}, so the engine can serve
 * a `plugin-experimental.tsx` with no build step: nothing is written to disk.
 *
 * @param entry - The absolute path of the browser part's entry.
 * @param read - Called with each file the build reads, before it is parsed, so a build that fails still names them.
 * @returns The entry's code, its chunks, and the chunks the entry needs at start.
 */
export async function buildExperimental(
  entry: string,
  read: (file: string) => void = () => undefined,
): Promise<ExperimentalBuild> {
  const output = await build({
    root: path.dirname(entry),
    configFile: false,
    envFile: false,
    logLevel: 'silent',
    plugins: [
      {
        name: 'conciv-experimental-read',
        enforce: 'pre',
        load(id) {
          const file = id.split('?')[0] ?? id
          if (path.isAbsolute(file)) read(file)
        },
      },
      ...experimental({entry, outFile: 'plugin-experimental.cjs'}),
    ],
    build: {write: false},
  })
  const [main, ...rest] = [output].flat().flatMap((result) => ('output' in result ? [result.output] : []))[0] ?? []
  if (!main) throw new Error(`${entry} built no bundle`)
  const chunks = rest.filter((item): item is Rolldown.OutputChunk => item.type === 'chunk')
  const names = chunks.map((chunk) => chunk.fileName)
  const local = (imports: readonly string[]) => imports.filter((file) => names.includes(file))
  return {
    code: main.code,
    chunks: chunks.map((chunk) => ({file: chunk.fileName, code: chunk.code, imports: local(chunk.imports)})),
    start: local(main.imports),
  }
}

/**
 * Builds a plugin's `./plugin-experimental` bundle with Vite: compiles Solid JSX, writes a CommonJS entry plus one
 * chunk per dynamic `import()`, which the app loads on demand over its engine socket, with Vite's manifest beside the
 * entry, and keeps the modules the app provides external, with Node built-ins. Another module of Effect, Solid or
 * conciv fails the build: the app does not provide it, and a bundled copy would not share the app's instance. The app
 * evaluates the bundle as a function body with no module URL, so `import.meta` is an empty object. It configures only
 * Vite's `client` environment, so a build that also has a server environment (the plugin's engine part) keeps it as is.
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

  return [
    {...solid(), apply: 'build', applyToEnvironment: inClient},
    {
      name: 'conciv-experimental',
      apply: 'build',
      enforce: 'pre',
      applyToEnvironment: inClient,
      configEnvironment: (name) => {
        if (name !== 'client') return
        return {
          build: {
            outDir: path.dirname(outFile),
            emptyOutDir: false,
            manifest: `${path.basename(outFile)}.manifest.json`,
            lib: {
              entry: options.entry ?? 'src/plugin-experimental.tsx',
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
      resolveId(source) {
        if (provided.includes(source) || isBuiltin(source)) return {id: source, external: true}

        if (/^(effect|solid-js|@conciv)\//.test(source))
          this.error(`${source} is not a module the conciv app provides to plugins: ${provided.join(', ')}`)
      },
    },
  ]
}
