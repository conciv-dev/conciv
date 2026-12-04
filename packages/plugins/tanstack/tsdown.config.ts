import {defineConfig} from 'tsdown'
import solid from 'unplugin-solid/rolldown'

export default defineConfig([
  {
    entry: ['src/tanstack.ts', 'src/rpc.ts'],
    platform: 'node',
    tsconfig: 'tsconfig.build.json',
    dts: true,
    unbundle: true,
    fixedExtension: false,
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
