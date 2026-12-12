import {defineConfig} from 'tsdown'

export default defineConfig({
  entry: ['src/index.ts'],
  platform: 'browser',
  tsconfig: 'tsconfig.build.json',
  dts: true,
  exports: true,
  unbundle: true,
})
