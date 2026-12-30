import {Effect} from 'effect'
import MagicString from 'magic-string'
import type {BundlerHooks} from '@conciv/backend-plugin-api/effect/plugin'

const INSTALL_ID = '@conciv/page-install.js'
const RESOLVED_INSTALL = `\0${INSTALL_ID}`
const INSTALL = `import "${INSTALL_ID}";`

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

const HASHBANG = /^#![^\n]*/u
const DIRECTIVES = /^(?:\s*(?:'[^'\n]*'|"[^"\n]*")(?:\s*;)?)+/u

function prologue(code: string) {
  const hashbang = HASHBANG.exec(code)?.[0].length ?? 0
  const directives = DIRECTIVES.exec(code.slice(hashbang))?.[0].length ?? 0
  if (hashbang === 0 && directives === 0) return {end: 0, separator: ''}
  return {end: hashbang + directives, separator: directives === 0 ? '\n' : ';'}
}

export function makePageHooks(appRoot: () => Effect.Effect<string | null>) {
  return {
    resolveId: (id: string) => Effect.succeed(id === INSTALL_ID ? RESOLVED_INSTALL : null),
    load: (id: string) => Effect.succeed(id === RESOLVED_INSTALL ? INSTALL_SOURCE : null),
    transform: (code: string, id: string) =>
      Effect.gen(function* () {
        const [file = ''] = id.split(/[?#]/u)
        if (!/\.(?:[cm]?[jt]s|[jt]sx)$/u.test(file) || /\0|virtual:|node_modules|[?&]raw\b|_virtual_/u.test(id))
          return null
        if (code.includes(INSTALL)) return null
        const root = yield* appRoot()
        if (root === null || !file.startsWith(root.endsWith('/') ? root : `${root}/`)) return null
        const {end, separator} = prologue(code)
        const magic = new MagicString(code).appendLeft(end, separator + INSTALL)
        return {code: magic.toString(), map: magic.generateMap({source: id, includeContent: true, hires: true})}
      }),
  } satisfies BundlerHooks
}
