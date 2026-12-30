import {defineConfig} from 'tsdown'
import solid from 'unplugin-solid/rolldown'

export default defineConfig({
  entry: ['src/index.ts', 'src/vite.ts', 'src/host.ts', 'src/grab.ts', 'src/page.ts'],
  platform: 'node',
  tsconfig: 'tsconfig.build.json',
  dts: true,
  exports: true,
  unbundle: true,
  fixedExtension: false,
  plugins: [solid()],
})
