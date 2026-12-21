import {defineConfig} from 'tsdown'
import solid from 'unplugin-solid/rolldown'

export default defineConfig({
  entry: ['src/page.ts', 'src/engine-builtins.ts', 'src/builtins.ts', 'src/test-utils.ts', 'src/runtime-entry.ts'],
  platform: 'node',
  tsconfig: 'tsconfig.build.json',
  dts: true,
  unbundle: true,
  fixedExtension: false,
  plugins: [solid()],
})
