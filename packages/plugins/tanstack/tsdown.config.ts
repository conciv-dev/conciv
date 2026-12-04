import {defineConfig} from 'tsdown'
import solid from 'unplugin-solid/rolldown'

export default defineConfig([
  {
    entry: [
      'src/tanstack.ts',
      'src/rpc.ts',
      'src/devtools-wrapper/router.ts',
      'src/devtools-wrapper/query.ts',
      'src/devtools-wrapper/unified.ts',
    ],
    platform: 'node',
    tsconfig: 'tsconfig.build.json',
    dts: true,
    unbundle: true,
    fixedExtension: false,
    deps: {neverBundle: ['react']},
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
