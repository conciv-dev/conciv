import {defineConfig, type Plugin} from 'vite'
import {Effect} from 'effect'
import {experimental} from '@conciv/frontend-plugin-api/vite'
import {concivTest} from '@internal/vitest-config/conciv-test'
import {devtoolsHooks} from './src/devtools.js'

function servedDevtools(): Plugin {
  const hooks = devtoolsHooks()
  return {
    name: 'conciv-tanstack-devtools-test',
    apply: 'serve',
    resolveId: (id) => Effect.runPromise(hooks.resolveId(id)),
    load: (id) => Effect.runPromise(hooks.load(id)),
  }
}

export default defineConfig({
  plugins: [experimental(), servedDevtools(), concivTest({browser: true})],
  publicDir: false,
})
