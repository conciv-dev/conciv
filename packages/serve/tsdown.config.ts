import {defineConfig} from 'tsdown'

export default defineConfig({
  entry: ['src/serve.ts', 'src/rpc.ts', 'src/rpc-handler-options.ts'],
  platform: 'node',
  tsconfig: 'tsconfig.build.json',
  dts: true,
  unbundle: true,
  fixedExtension: false,
})
