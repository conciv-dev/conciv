import react from '@vitejs/plugin-react'
import {tanstackStart} from '@tanstack/react-start/plugin/vite'
import {sentryTanstackStart} from '@sentry/tanstackstart-react/vite'
import {cloudflare} from '@cloudflare/vite-plugin'
import {relative, resolve} from 'node:path'
import {defineConfig, type Plugin, type Rolldown} from 'vite'
import tailwindcss from '@tailwindcss/vite'
import mdx from 'fumadocs-mdx/vite'
import conciv from '@conciv/it/plugin/vite'
import {concivTest} from '@internal/vitest-config/conciv-test'
import {sourceAnnotations} from './src/lib/source-annotations.ts'
import {brandAssetsAlias} from '@internal/brand/vite-alias'

const ONNX_RUNTIME_WASM_PREFIX = 'assets/ort-'

function dropOnnxRuntimeWasmFromServerBundle(): Plugin {
  return {
    name: 'drop-onnx-runtime-wasm-from-server-bundle',
    generateBundle(_options, bundle) {
      if (this.environment.name !== 'ssr') return
      Object.keys(bundle)
        .filter((fileName) => fileName.endsWith('.wasm') && fileName.startsWith(ONNX_RUNTIME_WASM_PREFIX))
        .forEach((fileName) => delete bundle[fileName])
    },
  }
}

const FIRST_PAINT = ['src/routes/docs/$.tsx', 'content/docs']

const EFFECT_PACKAGE = '/node_modules/effect/'

const NODE_MODULES = '/node_modules/'

function shownId(id: string): string {
  const at = id.lastIndexOf(NODE_MODULES)
  return at === -1 ? relative(import.meta.dirname, id) : id.slice(at + NODE_MODULES.length)
}

function isFirstPaint(chunk: Rolldown.OutputChunk, roots: readonly string[]): boolean {
  const file = chunk.facadeModuleId?.split('?')[0]
  return chunk.isEntry || (file !== undefined && roots.some((root) => file === root || file.startsWith(`${root}/`)))
}

function staticChunks(
  start: Rolldown.OutputChunk,
  chunks: ReadonlyMap<string, Rolldown.OutputChunk>,
): Rolldown.OutputChunk[] {
  const reached = new Map([[start.fileName, start]])
  for (const chunk of reached.values()) {
    for (const file of chunk.imports) {
      const next = chunks.get(file)
      if (next !== undefined && !reached.has(file)) reached.set(file, next)
    }
  }
  return [...reached.values()]
}

function moduleChain(options: {
  from: string
  to: string
  readStaticImports: (id: string) => readonly string[]
}): string[] {
  const parents = new Map<string, string | undefined>([[options.from, undefined]])
  for (const id of parents.keys()) {
    if (id === options.to) break
    for (const next of options.readStaticImports(id)) if (!parents.has(next)) parents.set(next, id)
  }
  const chain: string[] = []
  for (let at = parents.has(options.to) ? options.to : undefined; at !== undefined; at = parents.get(at)) {
    chain.unshift(at)
  }
  return chain.length > 0 ? chain : [options.to]
}

function firstPaintWithoutEffect(roots: readonly string[]): Plugin {
  const absoluteRoots = roots.map((root) => resolve(import.meta.dirname, root))
  return {
    name: 'first-paint-without-effect',
    generateBundle(_options, bundle) {
      if (this.environment.name !== 'client') return
      const chunks = new Map(
        Object.values(bundle)
          .filter((item) => item.type === 'chunk')
          .map((chunk) => [chunk.fileName, chunk]),
      )
      const readStaticImports = (id: string) => this.getModuleInfo(id)?.importedIds ?? []
      const failures = new Map<string, string>()
      for (const start of [...chunks.values()].filter((chunk) => isFirstPaint(chunk, absoluteRoots))) {
        for (const chunk of staticChunks(start, chunks)) {
          const effect = chunk.moduleIds.find((id) => id.includes(EFFECT_PACKAGE))
          if (effect === undefined || failures.has(chunk.fileName)) continue
          const chain = moduleChain({from: start.facadeModuleId ?? effect, to: effect, readStaticImports})
          failures.set(chunk.fileName, `${chain.map(shownId).join(' -> ')} (in ${chunk.fileName})`)
        }
      }
      if (failures.size > 0) {
        this.error(`A docs page loads Effect at first paint:\n${[...failures.values()].join('\n')}`)
      }
    },
  }
}

export default defineConfig(({mode}) => ({
  server: {
    port: 3001,
  },
  preview: {
    host: '127.0.0.1',
  },
  plugins: [
    sourceAnnotations(import.meta.dirname),
    dropOnnxRuntimeWasmFromServerBundle(),
    firstPaintWithoutEffect(FIRST_PAINT),
    mode !== 'test' && cloudflare({viteEnvironment: {name: 'ssr'}}),
    mdx(undefined, {updateViteConfig: false}),
    tailwindcss(),
    tanstackStart({
      prerender: {
        enabled: true,
        autoSubfolderIndex: false,
        filter: ({path}) => !path.startsWith('/assets/'),
      },
      pages: [{path: '/api/search'}],
    }),
    react(),
    conciv({widget: false}),
    concivTest(),
    sentryTanstackStart({org: 'conciv', project: 'site', authToken: process.env.SENTRY_AUTH_TOKEN, telemetry: false}),
  ],
  test: {
    coverage: {exclude: ['dist/**']},
  },
  optimizeDeps: {
    include: ['fumadocs-ui > react-remove-scroll > tslib'],
  },
  ssr: {
    noExternal: ['gsap', '@gsap/react'],
  },
  resolve: {
    tsconfigPaths: true,
    alias: [{find: /^tslib$/, replacement: 'tslib/tslib.es6.js'}, brandAssetsAlias],
  },
}))
