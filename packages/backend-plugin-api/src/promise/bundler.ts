import type {Transform} from './registration.js'
import type {BundlerCode, BundlerConfig, BundlerHookOptions, BundlerResolved, BundlerUrls} from '../effect/bundler.js'

export type {BundlerCode, BundlerHookOptions, SourceMap} from '../effect/bundler.js'

export interface BundlerHooks {
  readonly transform?: (code: string, id: string) => BundlerCode | Promise<BundlerCode>
  readonly resolveId?: (
    id: string,
    importer: string | undefined,
  ) => string | null | undefined | Promise<string | null | undefined>
  readonly load?: (id: string) => BundlerCode | Promise<BundlerCode>
}

export interface BundlerEditor {
  add(hooks: BundlerHooks, options?: BundlerHookOptions): void
}

export interface BundlerDomain {
  readonly transform: Transform<BundlerEditor>
  readonly config: () => Promise<BundlerConfig>
  readonly resolve: (spec: string, importer?: string) => Promise<BundlerResolved>
  readonly urls: () => Promise<BundlerUrls>
}
