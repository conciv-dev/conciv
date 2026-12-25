import {defineConfig} from 'tsdown'

export default defineConfig({
  entry: [
    'src/index.ts',
    'src/state-dir.ts',
    'src/engine-trust.ts',
    'src/migration-lock.ts',
    'src/log-settings.ts',
    'src/private-file.ts',
  ],
  platform: 'node',
  tsconfig: 'tsconfig.build.json',
  dts: true,
  exports: true,
  fixedExtension: false,
})
