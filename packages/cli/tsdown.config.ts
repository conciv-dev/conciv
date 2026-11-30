import {defineConfig} from 'tsdown'

export default defineConfig({
  entry: ['src/bin.ts', 'src/commands-json.ts'],
  platform: 'node',
  dts: false,
  fixedExtension: false,
})
