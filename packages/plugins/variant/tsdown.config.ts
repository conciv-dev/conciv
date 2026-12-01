import {defineConfig} from 'tsdown'
import solid from 'unplugin-solid/rolldown'

const entry = ['src/variant.ts', 'src/contracts/tools.ts']

export default defineConfig([
  {
    entry,
    platform: 'node',
    tsconfig: 'tsconfig.build.json',
    dts: false,
    fixedExtension: false,
    deps: {alwaysBundle: [/^@internal\/overlay(\/|$)/]},
  },
  {
    entry,
    platform: 'node',
    tsconfig: 'tsconfig.build.json',
    dts: {dtsOnly: true},
    unbundle: true,
    clean: false,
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
])
