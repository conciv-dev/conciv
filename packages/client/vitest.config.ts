import {defineConfig} from 'vitest/config'
import {concivTest} from '@internal/vitest-config/conciv-test'

export default defineConfig({
  optimizeDeps: {include: ['@tanstack/ai-solid']},
  plugins: [concivTest({browser: true})],
})
