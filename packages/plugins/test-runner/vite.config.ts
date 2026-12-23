import {defineConfig} from 'vitest/config'
import conciv from '@conciv/unplugin/vite'
import {concivTest} from '@internal/vitest-config/conciv-test'

export default defineConfig({
  plugins: [conciv(), concivTest({browser: true})],
  publicDir: false,
})
