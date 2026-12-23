import {defineConfig} from 'tsdown'
import solid from 'unplugin-solid/rolldown'
import {experimental} from '@conciv/backend-plugin-api/vite'

export default defineConfig([
  {
    entry: ['src/index.ts', 'src/rpc.ts'],
    platform: 'node',
    tsconfig: 'tsconfig.build.json',
    dts: true,
    exports: {
      customExports: (exports) => ({
        ...exports,
        './plugin-experimental': {types: './dist/plugin-experimental.d.cts', default: './dist/plugin-experimental.cjs'},
      }),
    },
    unbundle: true,
    fixedExtension: false,
    plugins: [experimental.rolldown({root: import.meta.dirname})],
  },
  ...['src/devtools-wrapper/router.ts', 'src/devtools-wrapper/query.ts', 'src/devtools-wrapper/unified.ts'].map(
    (file) => ({
      entry: [file],
      outDir: 'dist/devtools-wrapper',
      platform: 'browser' as const,
      tsconfig: 'tsconfig.build.json',
      dts: false,
      clean: false,
      fixedExtension: false,
      deps: {neverBundle: ['react', 'react-dom/client', /^@tanstack\//]},
    }),
  ),
  {
    entry: ['src/plugin-experimental.tsx'],
    platform: 'browser',
    tsconfig: 'tsconfig.build.json',
    dts: {dtsOnly: true},
    clean: false,
    plugins: [solid()],
  },
])
