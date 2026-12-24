import {fileURLToPath} from 'node:url'
import {defineConfig} from 'tsdown'
import {publishedPageHalfPaths} from '@conciv/types/plugin-layout'
import solid from 'unplugin-solid/rolldown'

function inPagePlugin(name: string): string {
  return fileURLToPath(new URL(name, import.meta.resolve('@internal/plugin-page/package.json')))
}

export default defineConfig({
  entry: ['src/mount.ts'],
  platform: 'browser',
  tsconfig: 'tsconfig.build.json',
  dts: {dtsOnly: true},
  deps: {neverBundle: [/\?inline$/]},
  plugins: [solid()],
  copy: [{from: publishedPageHalfPaths().map(inPagePlugin)}],
})
