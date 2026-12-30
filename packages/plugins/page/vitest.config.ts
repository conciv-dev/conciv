import solid from 'vite-plugin-solid'
import {defineConfig} from 'vitest/config'
import {concivTest} from '@internal/vitest-config/conciv-test'

export default defineConfig({
  plugins: [solid(), concivTest({browser: true})],
  optimizeDeps: {include: ['react', 'react-dom/client']},
})
