import {defineConfig} from 'vite'
import {experimental} from '@conciv/frontend-plugin-api/vite'
import {concivTest} from '@internal/vitest-config/conciv-test'

export default defineConfig({
  plugins: [experimental({entry: 'src/plugin-experimental.ts'}), concivTest({browser: true})],
  publicDir: false,
})
