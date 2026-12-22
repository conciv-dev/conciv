import {declaredHooks, transformDeclared, type BundlerHooks} from '../core/bundler-hooks.js'
import {isAppModule} from '../core/page-hooks.js'

type Options = {hooks: readonly BundlerHooks[]; root: string}

export default async function concivBundlerHooks(
  this: {getOptions: () => Options; resourcePath?: string},
  code: string,
): Promise<string> {
  const {hooks, root} = this.getOptions()
  const resource = this.resourcePath ?? ''

  if (!isAppModule(resource, root)) return code

  const declared = await declaredHooks(hooks)
  const transformed = await transformDeclared(declared, new Set(), code, resource)

  return transformed ?? code
}
