import {addPrelude, isAppModule} from '../core/prelude.js'

type Options = {specifiers: readonly string[]; root: string}

export default function concivPrelude(this: {getOptions: () => Options; resourcePath?: string}, code: string): string {
  const {specifiers, root} = this.getOptions()

  return isAppModule(this.resourcePath ?? '', root) ? addPrelude(code, specifiers) : code
}
