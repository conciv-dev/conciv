import {defineConfig} from 'tsdown'
import solid from 'unplugin-solid/rolldown'

export default defineConfig([
  {
    entry: ['src/solid-diffs.tsx'],
    platform: 'browser',
    tsconfig: 'tsconfig.build.json',
    dts: true,
    unbundle: true,
    plugins: [solid()],
  },
  {
    entry: ['src/diffs-worker.ts'],
    platform: 'browser',
    tsconfig: 'tsconfig.build.json',
    dts: false,
    clean: false,
    deps: {alwaysBundle: [/./]},
    outputOptions: {chunkFileNames: 'diffs-worker/[name]-[hash].js'},
  },
])
