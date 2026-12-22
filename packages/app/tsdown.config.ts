import {defineConfig} from 'tsdown'
import solid from 'unplugin-solid/rolldown'

const HALF = 'virtual:conciv-app/runtime-entry'

const INLINE_HALF = 'virtual:conciv-app/runtime-entry-inline'

const SOURCES: Record<string, string> = {
  [HALF]: "import '@internal/plugin-page/runtime-entry'\n",
  [INLINE_HALF]: "import '@internal/plugin-page/runtime-entry-inline'\n",
}

function halfEntry() {
  return {
    name: 'conciv-app-half-entry',
    resolveId: (id: string) => (id in SOURCES ? `\0${id}` : undefined),
    load: (id: string) => (id.startsWith('\0') ? SOURCES[id.slice(1)] : undefined),
  }
}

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
    entry: {'runtime-entry': HALF},
    platform: 'browser',
    tsconfig: 'tsconfig.build.json',
    dts: false,
    clean: false,
    fixedExtension: false,
    deps: {alwaysBundle: () => true, onlyBundle: false, onlyImport: []},
    plugins: [halfEntry()],
  },
  {
    entry: {'runtime-entry.inline': INLINE_HALF},
    platform: 'browser',
    tsconfig: 'tsconfig.build.json',
    dts: false,
    clean: false,
    fixedExtension: false,
    deps: {alwaysBundle: () => true, onlyBundle: false, onlyImport: []},
    plugins: [halfEntry()],
  },
])
