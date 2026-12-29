import {fileURLToPath} from 'node:url'
import {defineConfig, type UserConfig} from 'tsdown'

const DEVTOOLS_FRONTEND = 'react-devtools-inline/dist/frontend.js'

const REACT_WITH_CACHE = '\0conciv-react-with-cache'

const CACHE = fileURLToPath(new URL('src/react-devtools/frame-react-cache.ts', import.meta.url))

const shared: UserConfig = {
  platform: 'browser',
  format: 'iife',
  tsconfig: 'tsconfig.build.json',
  dts: false,
  minify: true,
  deps: {alwaysBundle: [/.*/]},
  define: {'process.env.NODE_ENV': '"production"'},
}

export default defineConfig([
  {
    ...shared,
    entry: ['src/react-devtools/frame.ts'],
    outDir: 'dist/devtools',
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
    ...shared,
    entry: ['src/react-devtools/backend.ts'],
    outDir: 'dist/devtools',
    globalName: 'concivReactDevtoolsBackend',
    outputOptions: {keepNames: true},
  },
])
