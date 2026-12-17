import {defineConfig} from 'tsdown'
import solid from 'unplugin-solid/rolldown'

export default defineConfig([
  {
    entry: ['src/index.ts', 'src/rpc.ts', 'src/runtime.ts'],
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
  },
  {
    entry: ['src/runtime-entry.ts'],
    platform: 'browser',
    tsconfig: 'tsconfig.build.json',
    dts: false,
    clean: false,
    fixedExtension: false,
    deps: {alwaysBundle: () => true, onlyBundle: false, onlyImport: []},
  },
  {
    entry: ['src/plugin-experimental.tsx'],
    platform: 'browser',
    tsconfig: 'tsconfig.build.json',
    dts: {dtsOnly: true},
    clean: false,
    plugins: [solid()],
  },
])
