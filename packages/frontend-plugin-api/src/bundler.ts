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
 * A plugin's bundler side, as `hooks` in its definition. The value is opaque and the runtime never calls it: the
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
 *   enforce: "pre",
 *   hooks: defineBundlerHook((ctx) => ctx.inject(() => install())),
 *   setup(ctx) {},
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

function marked(value: unknown): value is MarkedBundlerHook {
  if (typeof value !== 'object' || value === null) return false
  if (!('$$type' in value) || !('declare' in value)) return false

  return value.$$type === BUNDLER_HOOK && typeof value.declare === 'function'
}

export function isBundlerHook(value: unknown): value is BundlerHook {
  return marked(value)
}

/**
 * Runs a declaration's injected functions here, with the bundler's own hooks left out, for a plugin whose hooks did
 * not reach the page's own module graph.
 *
 * @param hook - The plugin's `hooks` declaration.
 * @param ctx - What the injected functions are given.
 */
export function injectOnPage(hook: unknown, ctx: InjectedContext): void {
  if (!marked(hook)) return

  const injected: Injected[] = []
  const ignore = () => {}

  hook.declare({inject: (fn) => void injected.push(fn), transform: ignore, resolveId: ignore, load: ignore})

  for (const fn of injected) fn(ctx)
}
