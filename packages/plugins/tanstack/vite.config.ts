import {defineConfig, type Plugin} from 'vite'
import {Effect} from 'effect'
import {experimental} from '@conciv/frontend-plugin-api/vite'
import {concivTest} from '@internal/vitest-config/conciv-test'
import {devtoolsHooks} from './src/devtools.js'

function servedDevtools(): Plugin {
  const hooks = devtoolsHooks(import.meta.dirname)
  return {
    name: 'conciv-tanstack-devtools-test',
    apply: 'serve',
    enforce: 'pre',
    config: () => ({
      optimizeDeps: {
        include: ['@tanstack/react-devtools', '@tanstack/react-router-devtools', '@tanstack/react-query-devtools'],
      },
    }),
    resolveId: (id, importer) => Effect.runPromise(hooks.resolveId(id, importer)),
    load: (id) => Effect.runPromise(hooks.load(id)),
  }
}

const DEVELOPMENT = {'process.env.NODE_ENV': JSON.stringify('development')}

function developmentBrowserTests(): Plugin {
  return {
    name: 'conciv-tanstack-development-browser-tests',
    config: (config, env) =>
      env.mode === 'test' && config.test?.browser?.enabled === true
        ? {define: DEVELOPMENT, optimizeDeps: {rolldownOptions: {transform: {define: DEVELOPMENT}}}}
        : undefined,
  }
}

export default defineConfig({
  plugins: [experimental(), servedDevtools(), developmentBrowserTests(), concivTest({browser: true})],
  publicDir: false,
})
