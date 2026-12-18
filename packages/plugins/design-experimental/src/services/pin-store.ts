import {Context, type Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {Decision} from '../model/decision.js'
import type {Edge} from '../model/edge.js'
import type {KeyedFile} from '../model/opening.js'
import type {Ref} from '../model/ref.js'
import type {DesignRef} from '../tools/schemas.js'

export type PinStore = {
  readonly edges: (input: {
    readonly route: string
    readonly design: DesignRef
  }) => Effect.Effect<readonly Edge[], DesignError>
  readonly replace: (input: {
    readonly route: string
    readonly design: DesignRef
    readonly under: Ref | null
    readonly edges: readonly Edge[]
  }) => Effect.Effect<void, DesignError>
  readonly decide: (input: {
    readonly route: string
    readonly design: DesignRef
    readonly decision: Decision
  }) => Effect.Effect<void, DesignError>
  readonly decisions: (input: {
    readonly route: string
    readonly design: DesignRef
  }) => Effect.Effect<readonly Decision[], DesignError>
  readonly openings: (file: string) => Effect.Effect<KeyedFile | null, DesignError>
  readonly keep: (input: {readonly file: string; readonly keyed: KeyedFile}) => Effect.Effect<void, DesignError>
}

export const PinStore = Context.Service<PinStore>('@conciv/plugin-design-experimental/services/PinStore')
