import {defineConfig} from 'tsdown'
import solid from 'unplugin-solid/rolldown'

export default defineConfig([
  {
    entry: ['src/page.ts', 'src/engine-builtins.ts', 'src/builtins.ts', 'src/test-utils.ts'],
    platform: 'node',
    tsconfig: 'tsconfig.build.json',
    dts: true,
    unbundle: true,
    fixedExtension: false,
    external: ['./prelude.js'],
    plugins: [solid()],
  },
  {
    entry: {prelude: 'src/prelude.ts'},
    platform: 'node',
    tsconfig: 'tsconfig.build.json',
    loader: {'.js': 'text'},
    deps: {alwaysBundle: [/^bippy\/dist\/install-hook-only\.iife\.js$/]},
    dts: true,
    clean: false,
    fixedExtension: false,
  },
])
