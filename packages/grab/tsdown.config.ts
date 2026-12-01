import {defineConfig} from 'tsdown'

export default defineConfig({
  entry: ['src/grab.ts', 'src/capture/capture.ts'],
  platform: 'browser',
  tsconfig: 'tsconfig.build.json',
  dts: true,
  unbundle: true,
})
