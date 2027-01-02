import {defineConfig} from 'tsdown'

export default defineConfig([
  {
    entry: {index: 'src/index.ts', effect: 'src/effect.ts', client: 'src/client/index.ts'},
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
    entry: ['src/index.ts', 'src/effect.ts', 'src/client/index.ts', 'src/server/index.ts'],
    platform: 'node',
    tsconfig: 'tsconfig.build.json',
    dts: {dtsOnly: true},
    unbundle: true,
    fixedExtension: false,
    clean: false,
  },
])
