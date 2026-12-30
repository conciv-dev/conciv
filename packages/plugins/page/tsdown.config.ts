import {fileURLToPath} from 'node:url'
import {defineConfig, type UserConfig} from 'tsdown'
import solid from 'unplugin-solid/rolldown'

const DEVTOOLS_FRONTEND = 'react-devtools-inline/dist/frontend.js'

const REACT_WITH_CACHE = '\0conciv-react-with-cache'

const CACHE = fileURLToPath(new URL('src/react-devtools/frame-react-cache.ts', import.meta.url))

const devtools: UserConfig = {
  platform: 'browser',
  format: 'iife',
  tsconfig: 'tsconfig.build.json',
  outDir: 'dist/devtools',
  dts: false,
  clean: false,
  minify: true,
  deps: {alwaysBundle: [/.*/]},
  define: {'process.env.NODE_ENV': '"production"'},
}

export default defineConfig([
  {
    entry: ['src/page.ts', 'src/engine-builtins.ts', 'src/builtins.ts', 'src/test-utils.ts'],
    platform: 'node',
    tsconfig: 'tsconfig.build.json',
    dts: true,
    unbundle: true,
    fixedExtension: false,
    deps: {neverBundle: [/\?raw$/]},
    plugins: [solid()],
  },
  {
    ...devtools,
    entry: ['src/react-devtools/frame.ts'],
    plugins: [
      {
        name: 'conciv-react-with-cache',
        resolveId(source: string, importer: string | undefined) {
          if (source !== 'react' || importer === undefined) return undefined
          return importer.includes(DEVTOOLS_FRONTEND) ? REACT_WITH_CACHE : undefined
        },
        load(id: string) {
          if (id !== REACT_WITH_CACHE) return undefined
          return `export * from 'react'\nexport {unstable_getCacheForType} from ${JSON.stringify(CACHE)}\n`
        },
      },
    ],
  },
  {
    ...devtools,
    entry: ['src/react-devtools/backend.ts'],
    globalName: 'concivReactDevtoolsBackend',
    outputOptions: {keepNames: true},
  },
])
