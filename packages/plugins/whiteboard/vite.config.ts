import {defineConfig} from 'vitest/config'
import conciv from '@conciv/unplugin/vite'
import {concivTest} from '@internal/vitest-config/conciv-test'

export default defineConfig(({mode}) => ({
  plugins: [conciv(), concivTest({browser: true})],
  publicDir: false,
  define: {
    'process.env.IS_PREACT': JSON.stringify('false'),
    ...(mode === 'test' ? {} : {'process.env.NODE_ENV': JSON.stringify('production')}),
  },
}))
