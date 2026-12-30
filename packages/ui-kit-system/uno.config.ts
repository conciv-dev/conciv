import {defineConfig} from 'unocss'
import {presetConciv} from '@internal/uno-preset'

export default defineConfig({
  content: {
    filesystem: ['src/**/*.{ts,tsx}'],
    pipeline: {include: [/\.[jt]sx?($|\?)/]},
  },

  presets: [presetConciv()],
})
