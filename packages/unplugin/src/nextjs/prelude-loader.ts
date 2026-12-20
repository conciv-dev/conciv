import {withRuntimeImport} from '../core/prelude.js'

type Options = {specifier: string}

export default function concivPrelude(this: {getOptions: () => Options}, code: string): string {
  return withRuntimeImport(code, this.getOptions().specifier)
}
