const BUNDLER_HOOK = '@conciv/BundlerHook'

export type BundlerTransformResult = string | {readonly code: string; readonly map?: unknown} | null | undefined | void

export type BundlerTransform = (code: string, id: string) => BundlerTransformResult | Promise<BundlerTransformResult>

export type BundlerResolved = string | {readonly id: string; readonly external?: boolean} | null | undefined | void

export type BundlerResolveId = (
  source: string,
  importer: string | undefined,
) => BundlerResolved | Promise<BundlerResolved>

export type BundlerLoaded = string | {readonly code: string; readonly map?: unknown} | null | undefined | void

export type BundlerLoad = (id: string) => BundlerLoaded | Promise<BundlerLoaded>

export type PageLogFields = {readonly message: string; readonly error?: unknown}

export interface PageLog {
  readonly error: (fields: PageLogFields) => void
  readonly warn: (fields: PageLogFields) => void
  readonly info: (fields: PageLogFields) => void
}

export interface InjectedContext {
  readonly id: string
  readonly log: PageLog
}

export type Injected = (ctx: InjectedContext) => void

export interface BundlerHookContext {
  readonly inject: (fn: Injected) => void
  readonly transform: (hook: BundlerTransform) => void
  readonly resolveId: (hook: BundlerResolveId) => void
  readonly load: (hook: BundlerLoad) => void
}

export type BundlerHookDeclaration = (ctx: BundlerHookContext) => void

/**
 * A plugin's bundler side, as `hooks` in its engine definition, beside its id. The value is opaque and the runtime never calls it: the
 * build anchors on this import and splits the declaration into the half the bundler runs and the half the host page
 * loads, so renaming the property cannot silently disable the feature.
 *
 * Because the build lifts what is registered here into a bundle of its own, the declaration says what it registers and
 * nothing else: its body is registration calls on the context, one per statement, and `inject` takes a function written
 * there. A conditional, a loop, a binding of its own or a call that makes the function fails the build, rather than
 * emitting a half that runs what the author guarded, or that reaches a binding the half does not carry. `enforce` is
 * read out of the emitted half by the host page's bundler, so it is written as a string there.
 *
 * @param declare - Registers the plugin's bundler hooks and its injected function.
 * @returns The marker the build reads.
 *
 * @example
 * ```ts
 * export default Plugin.define({
 *   id: "viewport",
 *   enforce: "pre",
 *   hooks: defineBundlerHook((ctx) => ctx.inject(() => install())),
 *   effect: (ctx) => Effect.void,
 * })
 * ```
 */
export function defineBundlerHook(declare: BundlerHookDeclaration): BundlerHook {
  const hook: MarkedBundlerHook = {$$type: BUNDLER_HOOK, version: 'v1', declare}

  return hook
}

export interface BundlerHook {
  readonly $$type: typeof BUNDLER_HOOK
}

type MarkedBundlerHook = BundlerHook & {
  readonly version: 'v1'
  readonly declare: BundlerHookDeclaration
}
