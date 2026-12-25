import {defineConfig} from 'tsdown'
import solid from 'unplugin-solid/rolldown'

export default defineConfig({
  entry: ['src/page.ts', 'src/prelude.ts', 'src/engine-builtins.ts', 'src/builtins.ts', 'src/test-utils.ts'],
  platform: 'node',
  tsconfig: 'tsconfig.build.json',
  dts: true,
  unbundle: true,
  fixedExtension: false,
  loader: {'.js': 'text'},
  deps: {alwaysBundle: [/^bippy\/dist\/install-hook-only\.iife\.js$/]},
  plugins: [solid()],
})
