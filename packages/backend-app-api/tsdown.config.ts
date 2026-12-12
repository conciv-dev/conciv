import {defineConfig} from 'tsdown'

export default defineConfig({
  entry: ['src/**/*.ts', '!src/**/*.test.ts', '!src/**/*.d.ts'],
  platform: 'node',
  tsconfig: 'tsconfig.build.json',
  dts: true,
  exports: {
    customExports: (exports) => ({'.': exports['.'], './*': './dist/*.js', './package.json': './package.json'}),
  },
  unbundle: true,
  fixedExtension: false,
})
