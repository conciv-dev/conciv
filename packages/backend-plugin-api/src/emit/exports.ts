import path from 'node:path'
import {resolvedEmission, type ExperimentalOptions} from './options.js'
import {sourceText} from './source-files.js'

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
  const {entry, outFile} = resolvedEmission(options)

  return {
    name: 'conciv-experimental-exports',
    tsdownConfig: (config: ExportsHost) =>
      sourceText(entry) === undefined ? undefined : exportsConfig(config, outFile),
  }
}
