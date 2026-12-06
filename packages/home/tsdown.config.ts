import {defineConfig} from 'tsdown'

export default defineConfig({
  entry: ['src/home.ts', 'src/state-dir.ts', 'src/engine-trust.ts', 'src/migration-lock.ts'],
  platform: 'node',
  tsconfig: 'tsconfig.build.json',
  dts: true,
  fixedExtension: false,
})
