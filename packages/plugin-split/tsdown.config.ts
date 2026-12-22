import {defineConfig} from 'tsdown'

export default defineConfig({
  entry: ['src/index.ts', 'src/vite.ts'],
  platform: 'node',
  tsconfig: 'tsconfig.build.json',
  dts: true,
  unbundle: true,
  fixedExtension: false,
})
