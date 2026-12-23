import {defineConfig} from 'tsdown'
import solid from 'unplugin-solid/rolldown'
import {experimental} from '@conciv/backend-plugin-api/vite'

export default defineConfig([
  {
    entry: [
      'src/index.ts',
      'src/rpc.ts',
      'src/config.ts',
      'src/test-utils.ts',
      'src/vitest.ts',
      'src/vitest-child.ts',
      'src/playwright.ts',
      'src/playwright-child.ts',
    ],
    platform: 'node',
    tsconfig: 'tsconfig.build.json',
    dts: true,
    exports: {
      exclude: ['vitest', 'vitest-child', 'playwright', 'playwright-child'],
      customExports: (exports) => ({
        ...exports,
        './plugin-experimental': {types: './dist/plugin-experimental.d.cts', default: './dist/plugin-experimental.cjs'},
      }),
    },
    unbundle: true,
    fixedExtension: false,
    plugins: [experimental.rolldown({root: import.meta.dirname})],
  },
  {
    entry: ['src/plugin-experimental.tsx'],
    platform: 'browser',
    tsconfig: 'tsconfig.build.json',
    dts: {dtsOnly: true},
    clean: false,
    plugins: [solid()],
  },
])
