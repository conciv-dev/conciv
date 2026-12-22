import {defineConfig} from 'tsdown'
import solid from 'unplugin-solid/rolldown'
import {pageHooks} from '@conciv/frontend-plugin-api/vite'

export default defineConfig({
  entry: ['src/page.ts', 'src/engine-builtins.ts', 'src/builtins.ts', 'src/test-utils.ts'],
  platform: 'node',
  tsconfig: 'tsconfig.build.json',
  dts: true,
  unbundle: true,
  fixedExtension: false,
  plugins: [solid(), pageHooks({root: import.meta.dirname, entry: 'src/renderer.tsx'})],
})
