import {defineConfig} from 'tsdown'
import solid from 'unplugin-solid/rolldown'

const FIXTURE_SOURCE = './dist/test/utils/figma-fixture-source.js'

export default defineConfig([
  {
    entry: ['src/index.ts'],
    platform: 'node',
    tsconfig: 'tsconfig.build.json',
    dts: true,
    exports: {
      customExports: (exports) => ({
        ...exports,
        './plugin-experimental': {types: './dist/plugin-experimental.d.cts', default: './dist/plugin-experimental.cjs'},
        './test/figma-fixture-source': FIXTURE_SOURCE,
      }),
    },
    fixedExtension: false,
  },
  {
    entry: ['src/plugin-experimental.tsx'],
    platform: 'browser',
    tsconfig: 'tsconfig.build.json',
    dts: {dtsOnly: true},
    clean: false,
    plugins: [solid()],
  },
  {
    entry: ['test/utils/figma-fixture-source.ts'],
    outDir: 'dist/test/utils',
    copy: [{from: 'test/fixtures/figma/pricing.json', to: 'dist/test/fixtures/figma'}],
    platform: 'node',
    tsconfig: 'tsconfig.build.json',
    dts: false,
    clean: false,
    fixedExtension: false,
  },
])
