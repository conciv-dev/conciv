import {defineConfig} from 'tsdown'

export default defineConfig({
  entry: ['src/index.ts', 'src/vite.ts', 'src/host.ts', 'src/grab.ts', 'src/page.ts', 'src/page-hooks.ts'],
  platform: 'node',
  tsconfig: 'tsconfig.build.json',
  dts: true,
  exports: true,
  unbundle: true,
  fixedExtension: false,
})
