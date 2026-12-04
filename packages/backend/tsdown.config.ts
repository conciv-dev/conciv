import {defineConfig} from 'tsdown'

export default defineConfig({
  entry: {start: 'src/start.ts'},
  platform: 'node',
  tsconfig: 'tsconfig.build.json',
  dts: true,
  fixedExtension: false,
  deps: {alwaysBundle: [/^@internal\/plugin-page(\/|$)/]},
})
