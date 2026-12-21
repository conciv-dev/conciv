import {declaredHooks, transformDeclared, type BundlerHalf} from '../core/bundler-hooks.js'
import {isAppModule} from '../core/prelude.js'

type Options = {halves: readonly BundlerHalf[]; root: string}

export default async function concivBundlerHooks(
  this: {getOptions: () => Options; resourcePath?: string},
  code: string,
): Promise<string> {
  const {halves, root} = this.getOptions()
  const resource = this.resourcePath ?? ''

  if (!isAppModule(resource, root)) return code

  const declared = await declaredHooks(halves)
  const transformed = await transformDeclared(declared, new Set(), code, resource)

  return transformed ?? code
}
