import {declaredHooks, transformDeclared, type BundlerHalf} from '../core/bundler-hooks.js'

type Options = {halves: readonly BundlerHalf[]}

export default async function concivBundlerHooks(
  this: {getOptions: () => Options; resourcePath?: string},
  code: string,
): Promise<string> {
  const declared = await declaredHooks(this.getOptions().halves)
  const transformed = await transformDeclared(declared, new Set(), code, this.resourcePath ?? '')

  return transformed ?? code
}
