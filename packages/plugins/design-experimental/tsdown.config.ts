import {defineConfig} from 'tsdown'

export default defineConfig({
  entry: ['src/index.ts'],
  platform: 'node',
  tsconfig: 'tsconfig.build.json',
  dts: true,
  exports: {
    customExports: (exports) => ({
      ...exports,
      './plugin-experimental': {types: './dist/plugin-experimental.d.cts', default: './dist/plugin-experimental.cjs'},
    }),
  },
  fixedExtension: false,
})
