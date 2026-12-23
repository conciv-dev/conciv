import {defineConfig} from 'tsdown'
import {experimental} from '@conciv/backend-plugin-api/rolldown'
import solid from 'unplugin-solid/rolldown'

export default defineConfig([
  {
    entry: ['src/index.ts', 'src/rpc.ts'],
    platform: 'node',
    tsconfig: 'tsconfig.build.json',
    dts: true,
    unbundle: true,
    fixedExtension: false,
    plugins: [experimental()],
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
