import {defineConfig} from 'tsdown'

export default defineConfig({
  entry: [
    'src/index.ts',
    'src/host.ts',
    'src/effect.ts',
    'src/effect/permission.ts',
    'src/effect/plugin.ts',
    'src/effect/rpc.ts',
    'src/effect/session.ts',
    'src/effect/tool.ts',
    'src/promise/adapter.ts',
    'src/vite.ts',
  ],
  platform: 'node',
  tsconfig: 'tsconfig.build.json',
  dts: true,
  exports: true,
  unbundle: true,
  fixedExtension: false,
})
