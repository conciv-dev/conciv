import {defineConfig} from 'tsdown'
import solid from 'unplugin-solid/rolldown'

export default defineConfig([
  {
    entry: ['src/ui-kit-chat.tsx', 'src/tools.tsx', 'src/draft-storage.ts', 'src/theme/code-theme.ts'],
    platform: 'browser',
    tsconfig: 'tsconfig.build.json',
    dts: true,
    unbundle: true,
    plugins: [solid()],
  },
  {
    entry: {'styled/highlight-worker': 'src/styled/highlight-worker.ts'},
    platform: 'browser',
    tsconfig: 'tsconfig.build.json',
    dts: false,
    clean: false,
    deps: {alwaysBundle: [/./]},
    outputOptions: {chunkFileNames: 'styled/highlight-worker/[name]-[hash].js'},
  },
  {
    entry: {'theme/fonts': 'src/theme/fonts.ts'},
    platform: 'browser',
    tsconfig: 'tsconfig.build.json',
    dts: {dtsOnly: true},
    clean: false,
    deps: {neverBundle: [/\?/]},
  },
])
