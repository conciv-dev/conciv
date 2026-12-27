import {defineConfig} from 'tsdown'
import solid from 'unplugin-solid/rolldown'

export default defineConfig([
  {
    entry: ['src/index.ts', 'src/rpc.ts'],
    platform: 'node',
    tsconfig: 'tsconfig.build.json',
    dts: true,
    exports: true,
    unbundle: true,
    fixedExtension: false,
  },
  {
    entry: ['src/builtins.ts'],
    platform: 'browser',
    tsconfig: 'tsconfig.build.json',
    dts: true,
    exports: true,
    clean: false,
    plugins: [solid()],
  },
])
