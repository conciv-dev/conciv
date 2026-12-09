import {defineConfig} from 'tsdown'

export default defineConfig({
  entry: ['src/uno-preset.ts', 'src/build-shadow-css.ts', 'src/panel.ts', 'src/media.ts', 'src/theme.ts'],
  platform: 'node',
  dts: false,
  fixedExtension: false,
})
