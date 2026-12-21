import {defineConfig} from 'tsdown'
import solid from 'unplugin-solid/rolldown'

export default defineConfig([
  {
    entry: ['src/mount.ts'],
    platform: 'browser',
    tsconfig: 'tsconfig.build.json',
    dts: {dtsOnly: true},
    deps: {neverBundle: [/\?inline$/]},
    plugins: [solid()],
  },
  {
    entry: ['src/runtime-entry.ts'],
    platform: 'browser',
    tsconfig: 'tsconfig.build.json',
    dts: false,
    clean: false,
    fixedExtension: false,
    deps: {alwaysBundle: () => true, onlyBundle: false, onlyImport: []},
  },
  {
    entry: ['src/runtime-entry.inline.ts'],
    platform: 'browser',
    tsconfig: 'tsconfig.build.json',
    dts: false,
    clean: false,
    fixedExtension: false,
    deps: {alwaysBundle: () => true, onlyBundle: false, onlyImport: []},
  },
])
