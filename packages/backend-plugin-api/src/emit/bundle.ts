import {isBuiltin} from 'node:module'
import path from 'node:path'
import {build, type OutputChunk, type Plugin} from 'rolldown'
import solid from 'unplugin-solid/rolldown'
import {modulePath, moduleQuery} from '@conciv/types/module-id'
import {pluginSharedModules, pluginWindowModules} from '@conciv/types/plugin-modules'
import {splitSetup} from '../split/analyse.js'
import {langOfFile} from '../split/lang.js'
import {keptChunks} from './chunks.js'
import {inlineCss} from './inline-css.js'
import {sourceText} from './source-files.js'

const provided: readonly string[] = [...pluginSharedModules, ...pluginWindowModules]

const HOOKS_MODULE = 'conciv:split-hooks'

const SETUP_MODULE = 'conciv:split-setup'

const HOOKS_QUERY = 'conciv-hooks'

const SETUP_QUERY = 'conciv-setup'

const SPLIT_SETUP = '__splitSetup'

const SPLIT_STUB = `the conciv app loads this plugin's setup through ${SPLIT_SETUP}`

const SPLIT_ENTRY = [
  `import definition from '${HOOKS_MODULE}'`,
  `export const ${SPLIT_SETUP} = () => import('${SETUP_MODULE}').then((chunk) => chunk.default.setup)`,
  `export default {...definition, setup: () => {throw new Error("${SPLIT_STUB}")}}`,
  '',
].join('\n')

export interface BundleBuild {
  readonly root: string
  readonly entry: string
  readonly outFile: string
}

const BETWEEN = /^(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)+/u

function pastTrailingComma(code: string, end: number): number {
  const rest = code.slice(end)
  const between = BETWEEN.exec(rest)?.[0].length ?? 0

  return rest.slice(between).startsWith(',') ? end + between + 1 : end
}

function splitQuery(id: string, entry: string): string | undefined {
  const query = moduleQuery(id)

  if (query !== HOOKS_QUERY && query !== SETUP_QUERY) return undefined

  return modulePath(id) === entry ? query : undefined
}

function splitTarget(source: string, entry: string): string | undefined {
  if (source === HOOKS_MODULE) return `${entry}?${HOOKS_QUERY}`

  return source === SETUP_MODULE ? `${entry}?${SETUP_QUERY}` : undefined
}

function bundlePlugin(bundle: BundleBuild, splits: boolean): Plugin {
  return {
    name: 'conciv-experimental-split',
    transform(code: string, id: string) {
      if (modulePath(id) !== bundle.entry) return undefined
      const query = moduleQuery(id)

      if (query === SETUP_QUERY) return undefined

      const setup = splits ? splitSetup(code, langOfFile(bundle.entry)) : undefined

      if (query !== HOOKS_QUERY) return setup === undefined ? undefined : {code: SPLIT_ENTRY, map: null}

      if (setup === undefined) this.error(`${bundle.entry} no longer declares the setup to split`)
      if (!code.slice(setup.start).startsWith('setup'))
        this.error(`the setup of ${bundle.entry} could not be read where it was parsed`)

      return {code: code.slice(0, setup.start) + code.slice(pastTrailingComma(code, setup.end)), map: null}
    },
    resolveId(source: string) {
      if (provided.includes(source) || isBuiltin(source)) return {id: source, external: true}

      if (/^(effect|solid-js|@conciv)\//.test(source))
        this.error(`${source} is not a module the conciv app provides to plugins: ${provided.join(', ')}`)

      return splitTarget(source, bundle.entry) ?? (splitQuery(source, bundle.entry) === undefined ? undefined : source)
    },
    load(id: string) {
      if (splitQuery(id, bundle.entry) === undefined) return undefined

      const code = sourceText(bundle.entry)

      return code === undefined ? undefined : {code, moduleType: langOfFile(bundle.entry)}
    },
  }
}

export async function buildBundle(bundle: BundleBuild, splits: boolean): Promise<readonly OutputChunk[]> {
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

  return keptChunks(output.output)
}
