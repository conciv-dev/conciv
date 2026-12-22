import {fileURLToPath} from 'node:url'
import {defineConfig} from 'tsdown'
import solid from 'unplugin-solid/rolldown'

function builtHalf(specifier: string): string {
  return fileURLToPath(import.meta.resolve(specifier))
}

export default defineConfig({
  entry: ['src/mount.ts'],
  platform: 'browser',
  tsconfig: 'tsconfig.build.json',
  dts: {dtsOnly: true},
  deps: {neverBundle: [/\?inline$/]},
  plugins: [solid()],
  copy: [
    {
      from: [builtHalf('@internal/plugin-page/runtime-entry'), builtHalf('@internal/plugin-page/runtime-entry-inline')],
    },
  ],
})
