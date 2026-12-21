import {isAppModule, withRuntimeImport} from '../core/prelude.js'

type Options = {specifier: string; root: string}

export default function concivPrelude(this: {getOptions: () => Options; resourcePath?: string}, code: string): string {
  const {specifier, root} = this.getOptions()

  return isAppModule(this.resourcePath ?? '', root) ? withRuntimeImport(code, specifier) : code
}
