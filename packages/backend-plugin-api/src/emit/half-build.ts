import {isBuiltin} from 'node:module'
import path from 'node:path'
import {build, type Plugin} from 'rolldown'
import {keptChunks} from './chunks.js'
import {namedFrom} from './source-files.js'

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

export interface HalfBuild {
  readonly root: string
  readonly entry: string
  readonly hooksFile: string
  readonly source: string
}

function resolvedHere(source: string, id: string): boolean {
  return source === id || source.startsWith('.') || path.isAbsolute(source)
}

function pageHalfPlugin(half: HalfBuild, id: string): Plugin {
  const names = namedFrom(half.root, half.hooksFile)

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

export async function buildPageHalf(half: HalfBuild): Promise<string> {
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

  return keptChunks(output.output)[0]?.code ?? ''
}

export async function buildBundlerHalf(half: HalfBuild): Promise<string> {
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

  return keptChunks(output.output)[0]?.code ?? ''
}
