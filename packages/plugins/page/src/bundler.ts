import {Effect} from 'effect'
import MagicString from 'magic-string'
import type {BundlerHooks} from '@conciv/backend-plugin-api/effect/plugin'

const INSTALL_ID = '@conciv/page-install.js'
const RESOLVED_INSTALL = `\0${INSTALL_ID}`
const INSTALL = `import "${INSTALL_ID}";`

function installSource(bippy: string) {
  return `import {instrument} from ${JSON.stringify(bippy)}
try {
  instrument({})
} catch (cause) {
  reportError(new Error("The React DevTools hook is unavailable.", {cause}))
}
`
}

const HASHBANG = /^#![^\n]*/u
const DIRECTIVES = /^(?:\s*(?:'[^'\n]*'|"[^"\n]*")(?:\s*;)?)+/u

function prologue(code: string) {
  const hashbang = HASHBANG.exec(code)?.[0].length ?? 0
  const directives = DIRECTIVES.exec(code.slice(hashbang))?.[0].length ?? 0
  if (hashbang === 0 && directives === 0) return {end: 0, separator: ''}
  return {end: hashbang + directives, separator: directives === 0 ? '\n' : ';'}
}

export function makePageHooks(served: {
  appRoot: () => Effect.Effect<string | null>
  bippy: () => Effect.Effect<string | null>
}) {
  return {
    resolveId: (id: string) => Effect.succeed(id === INSTALL_ID ? RESOLVED_INSTALL : null),
    load: (id: string) =>
      id === RESOLVED_INSTALL
        ? served.bippy().pipe(Effect.map((path) => (path === null ? null : installSource(path))))
        : Effect.succeed(null),
    transform: (code: string, id: string) =>
      Effect.gen(function* () {
        const [file = ''] = id.split(/[?#]/u)
        if (!/\.(?:[cm]?[jt]s|[jt]sx)$/u.test(file) || /\0|virtual:|node_modules|[?&]raw\b|_virtual_/u.test(id))
          return null
        if (code.includes(INSTALL)) return null
        const root = yield* served.appRoot()
        if (root === null || !file.startsWith(root.endsWith('/') ? root : `${root}/`)) return null
        const {end, separator} = prologue(code)
        const magic = new MagicString(code).appendLeft(end, separator + INSTALL)
        return {code: magic.toString(), map: magic.generateMap({source: id, includeContent: true, hires: true})}
      }),
  } satisfies BundlerHooks
}
