import {defineConfig, type Plugin} from 'vite'
import {Effect} from 'effect'
import {experimental} from '@conciv/frontend-plugin-api/vite'
import {concivTest} from '@internal/vitest-config/conciv-test'
import {devtoolsHooks} from './src/devtools.js'

function servedDevtools(): Plugin {
  return {
    name: 'conciv-tanstack-devtools-test',
    apply: 'serve',
    resolveId(id, importer) {
      const hooks = devtoolsHooks((spec) =>
        Effect.promise(() => this.resolve(spec, undefined, {skipSelf: true})).pipe(
          Effect.map((resolved) => ({id: resolved?.id ?? null})),
        ),
      )
      return Effect.runPromise(hooks.resolveId(id, importer))
    },
    load: (id) => Effect.runPromise(devtoolsHooks(() => Effect.succeed({id: null})).load(id)),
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
