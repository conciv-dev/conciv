import type {EvlogError} from 'evlog'
import * as Plugin from '@conciv/protocol/schema/plugin'
import {Context, type Effect, type Exit, type Stream} from 'effect'
import type {
  BundlerCode,
  BundlerHooks,
  Plugin as PluginDefinition,
  Services,
} from '@conciv/backend-plugin-api/effect/plugin'

export interface Interface {
  readonly activate: (plugins: readonly Generation[], failures?: readonly Failure[]) => Effect.Effect<void>
  readonly list: () => Effect.Effect<Plugin.Info[]>
  readonly transform: (code: string, id: string) => Effect.Effect<TransformedCode | null, EvlogError>
  readonly resolveId: (id: string, importer: string | undefined) => Effect.Effect<string | null, EvlogError>
  readonly load: (id: string) => Effect.Effect<TransformedCode | null, EvlogError>
  readonly preambles: () => Effect.Effect<ReadonlyArray<{readonly plugin: string; readonly source: string}>, EvlogError>
  readonly bundlerChanges: Stream.Stream<void>
  readonly experimental: (id: Plugin.Id) => Effect.Effect<Plugin.ExperimentalBundle | undefined, Plugin.ChunkNotFound>
  readonly experimentalChunk: (
    id: Plugin.Id,
    file: string,
  ) => Effect.Effect<Plugin.ExperimentalChunks | undefined, Plugin.ChunkNotFound>
  readonly close: (exit: Exit.Exit<unknown, unknown>) => Effect.Effect<void>
  readonly awaitActivation: Effect.Effect<void>
  readonly hold: () => Effect.Effect<Effect.Effect<void>>
}

export type TransformedCode = Exclude<BundlerCode, string | null | undefined>

export type BundlerRegistration = {readonly plugin: string; readonly hooks: BundlerHooks; readonly order: number}

export interface BundlerRegistry {
  add(registration: BundlerRegistration): void
}

export type BundlerHook = 'transform' | 'resolveId' | 'load'

export type Failure = Plugin.Info & {readonly state: Extract<Plugin.State, {readonly status: 'failed'}>}

export type Generation = PluginDefinition<Services, Error> & {
  readonly revision: string
  readonly source?: Plugin.Source
  readonly features?: Plugin.Features
  readonly options?: typeof Plugin.Options.Type
  readonly experimental?: Omit<Plugin.ExperimentalBundle, 'chunks' | 'file'> & {
    readonly file: string
    readonly chunks: Chunks
  }
}

export type Chunks = {
  readonly start: readonly string[]
  readonly files: ReadonlyMap<string, {readonly sha256: string; readonly imports: readonly string[]}>
}

export const Service = Context.Service<Interface>('@conciv/Plugin')

export const awaitActivation = Service.use((plugins) => plugins.awaitActivation)
