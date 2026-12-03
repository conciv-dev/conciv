import {defineConfig, type Plugin} from 'vite'
import {Effect} from 'effect'
import {experimental} from '@conciv/frontend-plugin-api/vite'
import {concivTest} from '@internal/vitest-config/conciv-test'
import {devtoolsHooks} from './src/devtools.js'

function servedDevtools(): Plugin {
  const hooks = devtoolsHooks(import.meta.dirname)
  const served = {requests: 0}
  return {
    name: 'conciv-tanstack-devtools-test',
    apply: 'serve',
    resolveId: (id) => Effect.runPromise(hooks.resolveId(id)),
    load: (id) => Effect.runPromise(hooks.load(id)),
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.url?.startsWith('/@id/__x00__virtual:conciv-tanstack-devtools/')) served.requests += 1
        if (request.url !== '/__conciv-tanstack-devtools-requests') return next()
        response.setHeader('content-type', 'application/json')
        response.end(JSON.stringify(served))
      })
    },
  }
}

export default defineConfig({
  plugins: [experimental(), servedDevtools(), concivTest({browser: true})],
  publicDir: false,
})
