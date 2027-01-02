import {defineConfig} from 'tsdown'

export default defineConfig([
  {
    entry: {
      'promise/index': 'src/promise/index.ts',
      'effect/index': 'src/effect/index.ts',
      'client/index': 'src/client/index.ts',
    },
    platform: 'browser',
    failOnWarn: true,
    dts: false,
    fixedExtension: false,
  },
  {
    entry: ['src/server/index.ts'],
    platform: 'node',
    unbundle: true,
    root: 'src',
    dts: false,
    fixedExtension: false,
    clean: false,
  },
  {
    entry: ['src/promise/index.ts', 'src/effect/index.ts', 'src/client/index.ts', 'src/server/index.ts'],
    platform: 'node',
    tsconfig: 'tsconfig.build.json',
    dts: {dtsOnly: true},
    unbundle: true,
    fixedExtension: false,
    clean: false,
  },
])
