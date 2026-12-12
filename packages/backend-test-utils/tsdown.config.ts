import {defineConfig} from 'tsdown'

const entry = ['src/index.ts', 'src/browser.ts', 'src/vitest.ts']

export default defineConfig([
  {
    entry,
    platform: 'node',
    tsconfig: 'tsconfig.build.json',
    dts: false,
    exports: {
      exclude: ['browser'],
      customExports: (exports) => ({...exports, '.': {browser: './dist/browser.js', default: exports['.']}}),
    },
    fixedExtension: false,
  },
  ...entry.map((file) => ({
    entry: [file],
    platform: 'node' as const,
    tsconfig: 'tsconfig.build.json',
    dts: {dtsOnly: true},
    clean: false,
    fixedExtension: false,
  })),
])
