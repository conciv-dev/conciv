import {Effect} from 'effect'
import MagicString from 'magic-string'
import bippy from './.generated/bippy.js'
import type {BundlerHooks} from '@conciv/backend-plugin-api/effect/plugin'

const BIPPY = '@conciv/page-bippy.js'
const RESOLVED_BIPPY = `\0${BIPPY}`
const INSTALL = `import "${BIPPY}";`

const HASHBANG = /^#![^\n]*/u
const DIRECTIVES = /^(?:\s*(?:'[^'\n]*'|"[^"\n]*")(?:\s*;)?)+/u

function prologue(code: string) {
  const hashbang = HASHBANG.exec(code)?.[0].length ?? 0
  const directives = DIRECTIVES.exec(code.slice(hashbang))?.[0].length ?? 0
  if (hashbang === 0 && directives === 0) return {end: 0, separator: ''}
  return {end: hashbang + directives, separator: directives === 0 ? '\n' : ';'}
}

export const pageHooks = {
  resolveId: (id) => Effect.succeed(id === BIPPY ? RESOLVED_BIPPY : null),
  load: (id) => Effect.succeed(id === RESOLVED_BIPPY ? bippy : null),
  transform: (code, id) =>
    Effect.try(() => {
      const [file = ''] = id.split(/[?#]/u)
      if (!/\.(?:[cm]?[jt]s|[jt]sx)$/u.test(file) || /\0|virtual:|node_modules|[?&]raw\b|_virtual_/u.test(id))
        return null
      if (file === BIPPY || code.includes(INSTALL)) return null
      const {end, separator} = prologue(code)
      const magic = new MagicString(code).appendLeft(end, separator + INSTALL)
      return {code: magic.toString(), map: magic.generateMap({source: id, includeContent: true, hires: true})}
    }),
} satisfies BundlerHooks
