import {fileURLToPath} from 'node:url'
import {defineConfig} from 'tsdown'
import {publishedBundlerPath} from '@conciv/types/plugin-layout'
import solid from 'unplugin-solid/rolldown'

function pageHalf(name: string): string {
  return fileURLToPath(new URL(name, import.meta.resolve('@internal/plugin-page/package.json')))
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
      from: [
        pageHalf(publishedBundlerPath('pageHalf')),
        pageHalf(publishedBundlerPath('pageHalfShared')),
        pageHalf(publishedBundlerPath('pageHalfInline')),
      ],
    },
  ],
})
