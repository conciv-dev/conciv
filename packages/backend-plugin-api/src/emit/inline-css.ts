import path from 'node:path'
import type {Plugin} from 'rolldown'
import {modulePath, moduleQuery} from '@conciv/types/module-id'
import {inlineTarget, packageName} from './package-target.js'
import {sourceText} from './source-files.js'

const INLINE_QUERY = 'inline'

export function inlineCss(root: string): Plugin {
  return {
    name: 'conciv-inline-css',
    resolveId: (source: string, importer: string | undefined) =>
      moduleQuery(source) !== INLINE_QUERY
        ? undefined
        : modulePath(source).startsWith('.')
          ? `${path.resolve(path.dirname(importer ?? root), modulePath(source))}?${INLINE_QUERY}`
          : source,
    load(id: string) {
      if (moduleQuery(id) !== INLINE_QUERY) return undefined

      const target = inlineTarget(id, root)
      const text = target === undefined ? undefined : sourceText(target)

      if (text === undefined) {
        this.error(
          `${modulePath(id)} cannot be read as inline css: ${packageName(modulePath(id)).name} offers no target for it that this build can resolve`,
        )

        return undefined
      }

      return {code: text, moduleType: 'text'}
    },
  }
}
