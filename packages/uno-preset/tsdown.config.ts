import {defineConfig} from 'tsdown'

export default defineConfig({
  entry: ['src/uno-preset.ts', 'src/build-shadow-css.ts', 'src/theme.ts', 'src/colors.ts'],
  platform: 'node',
  dts: false,
  fixedExtension: false,
})
