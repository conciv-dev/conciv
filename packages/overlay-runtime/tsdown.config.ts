import {defineConfig} from 'tsdown'

export default defineConfig({
  entry: {'overlay-runtime.global': 'src/global.ts'},
  format: 'iife',
  platform: 'browser',
  tsconfig: 'tsconfig.build.json',
  dts: false,
  outputOptions: {entryFileNames: '[name].js'},
})
