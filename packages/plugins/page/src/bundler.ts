import {Effect} from 'effect'
import {type BundlerHooks, INSTALL} from '@conciv/backend-plugin-api/effect/plugin'

const INSTALL_SOURCE = `const hook = typeof window === 'undefined' ? null : window.__REACT_DEVTOOLS_GLOBAL_HOOK__
if (hook && hook.renderers && typeof hook.inject === 'function' && !hook.__concivKeepsRenderers) {
  const inject = hook.inject
  hook.__concivKeepsRenderers = true
  hook.inject = function (renderer) {
    const id = inject.call(this, renderer)
    if (!hook.renderers.has(id)) hook.renderers.set(id, renderer)
    return id
  }
}
`

export const pageHooks = {
  load: (id: string) => Effect.succeed(id === INSTALL ? INSTALL_SOURCE : null),
} satisfies BundlerHooks
