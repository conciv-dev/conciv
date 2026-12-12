import {defineConfig} from 'tsdown'

export default defineConfig({
  entry: ['src/index.ts', 'src/rpc.ts'],
  platform: 'node',
  tsconfig: 'tsconfig.build.json',
  dts: true,
  exports: true,
  unbundle: true,
  fixedExtension: false,
})
