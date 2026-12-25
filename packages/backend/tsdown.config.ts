import {defineConfig} from 'tsdown'

export default defineConfig({
  entry: ['src/index.ts', 'src/preludes.ts'],
  platform: 'node',
  tsconfig: 'tsconfig.build.json',
  dts: true,
  exports: true,
  fixedExtension: false,
  deps: {alwaysBundle: [/^@internal\/plugin-page(\/|$)/]},
})
