import {resolve} from 'node:path'
import {hooksSource} from '../core/hooks-files.js'
import {isAppModule} from '../core/page-hooks.js'
import {addPrelude, asInlineBlock, withInlinedSource} from '../core/source-text.js'

type Options = {
  specifiers: readonly string[]
  root: string
  inline?: readonly string[]
  entry?: string
}

export default function concivPrelude(this: {getOptions: () => Options; resourcePath?: string}, code: string): string {
  const {specifiers, root, inline, entry} = this.getOptions()
  const path = this.resourcePath ?? ''

  if (!isAppModule(path, root)) return code

  const injected = addPrelude(code, specifiers)

  if (inline === undefined || entry === undefined || resolve(path) !== resolve(entry)) return injected

  return inline.reduce((text, file) => withInlinedSource(text, asInlineBlock(hooksSource(file))), injected)
}
