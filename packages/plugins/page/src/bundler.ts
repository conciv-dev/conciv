import {Effect} from 'effect'
import {parseSync} from 'oxc-parser'
import MagicString from 'magic-string'
import bippy from './.generated/bippy.js'
import type {BundlerHooks} from '@conciv/backend-plugin-api/effect/plugin'

const BIPPY = '@conciv/page-bippy.js'
const RESOLVED_BIPPY = `\0${BIPPY}`
const INSTALL = `import "${BIPPY}";`

function prologue(code: string, file: string) {
  if (!/^\s*['"/#]/u.test(code)) return {end: 0, separator: ''}
  const {program} = parseSync(file, code, {sourceType: 'module'})
  const hashbang = program.hashbang?.end ?? 0
  let end = hashbang
  for (const statement of program.body) {
    if (statement.type !== 'ExpressionStatement' || statement.directive == null) break
    end = statement.end
  }
  if (end === 0) return {end, separator: ''}
  return {end, separator: end === hashbang ? '\n' : ';'}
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
      const {end, separator} = prologue(code, file)
      const magic = new MagicString(code).appendLeft(end, separator + INSTALL)
      return {code: magic.toString(), map: magic.generateMap({source: id, includeContent: true, hires: true})}
    }),
} satisfies BundlerHooks
