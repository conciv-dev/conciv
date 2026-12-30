import type {Effect} from 'effect'
import type {EvlogError} from 'evlog'
import type {Transform} from './registration.js'
import type * as Bundler from '@conciv/protocol/schema/bundler'

export interface SourceMap {
  readonly version: number
  readonly mappings: string
  readonly names: string[]
  readonly sources: string[]
  readonly sourcesContent?: (string | null)[] | undefined
  readonly file?: string | undefined
  readonly sourceRoot?: string | undefined
}

export type BundlerCode =
  | string
  | {readonly code: string; readonly map?: string | SourceMap | null | undefined}
  | null
  | undefined

export interface BundlerHooks {
  readonly transform?: (code: string, id: string) => Effect.Effect<BundlerCode, unknown>
  readonly resolveId?: (id: string, importer: string | undefined) => Effect.Effect<string | null | undefined, unknown>
  readonly load?: (id: string) => Effect.Effect<BundlerCode, unknown>
}

export const PREAMBLE = 'conciv:preamble'

export interface BundlerHookOptions {
  readonly enforce?: 'pre' | 'post'
}

export interface BundlerEditor {
  add(hooks: BundlerHooks, options?: BundlerHookOptions): void
}

export type BundlerConfig = ReturnType<Bundler.BundlerBridge['config']>
export type BundlerResolved = Awaited<ReturnType<Bundler.BundlerBridge['resolve']>>
export type BundlerUrls = ReturnType<Bundler.BundlerBridge['urls']>

export interface BundlerDomain {
  readonly transform: Transform<BundlerEditor>
  readonly config: () => Effect.Effect<BundlerConfig, EvlogError>
  readonly resolve: (spec: string, importer?: string) => Effect.Effect<BundlerResolved, EvlogError>
  readonly urls: () => Effect.Effect<BundlerUrls, EvlogError>
}
