import {defineConfig} from 'vitest/config'
import {concivTest} from '@internal/vitest-config/conciv-test'

export default defineConfig({plugins: [concivTest({browser: true, environment: 'happy-dom'})]})
