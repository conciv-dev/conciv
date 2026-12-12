import {defineConfig} from 'tsdown'

export default defineConfig({
  entry: ['src/bin.ts', 'src/index.ts'],
  platform: 'node',
  tsconfig: 'tsconfig.build.json',
  dts: true,
  exports: {exclude: ['bin'], bin: {'conciv-try': 'src/bin.ts'}},
  unbundle: true,
  fixedExtension: false,
})
