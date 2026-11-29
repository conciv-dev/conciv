import {defineConfig} from 'tsdown'
import solid from 'unplugin-solid/rolldown'

export default defineConfig({
  entry: ['src/solid-diffs.tsx', 'src/diffs-worker.ts'],
  platform: 'browser',
  tsconfig: 'tsconfig.build.json',
  dts: true,
  unbundle: true,
  plugins: [solid()],
})
