import {defineConfig} from 'tsdown'
import solid from 'unplugin-solid/rolldown'
import {experimental} from '@conciv/backend-plugin-api/rolldown'

export default defineConfig({
  entry: ['src/page.ts', 'src/engine-builtins.ts', 'src/builtins.ts', 'src/test-utils.ts'],
  platform: 'node',
  tsconfig: 'tsconfig.build.json',
  dts: true,
  unbundle: true,
  fixedExtension: false,
  plugins: [solid(), experimental({root: import.meta.dirname, engine: 'src/page.ts'})],
})
