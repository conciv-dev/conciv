import {defineConfig} from 'tsdown'

export default defineConfig([
  {
    entry: {index: 'src/index.ts', client: 'src/client/index.ts'},
    platform: 'browser',
    failOnWarn: true,
    dts: false,
    fixedExtension: false,
    deps: {neverBundle: ['#unit-storage']},
  },
  {
    entry: ['src/server/index.ts', 'src/unit-storage.node.ts', 'src/unit-storage.default.ts'],
    platform: 'node',
    unbundle: true,
    root: 'src',
    dts: false,
    fixedExtension: false,
    clean: false,
    deps: {neverBundle: ['#unit-storage']},
  },
  {
    entry: ['src/index.ts', 'src/client/index.ts', 'src/server/index.ts', 'src/unit-storage.node.ts'],
    platform: 'node',
    tsconfig: 'tsconfig.build.json',
    dts: {dtsOnly: true},
    unbundle: true,
    fixedExtension: false,
    clean: false,
    deps: {neverBundle: ['#unit-storage']},
  },
])
