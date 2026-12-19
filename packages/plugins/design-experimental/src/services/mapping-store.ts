import {Context, type Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {Mapping} from '../model/mapping.js'
import type {KeyedFile} from '../model/opening.js'
import type {DesignRef} from '../tools/schemas.js'

export type MappingTarget = {readonly route: string; readonly design: DesignRef}

export type MappingStore = {
  readonly read: (input: MappingTarget) => Effect.Effect<Mapping | null, DesignError>
  readonly write: (input: MappingTarget & {readonly mapping: Mapping}) => Effect.Effect<void, DesignError>
  readonly openings: (file: string) => Effect.Effect<KeyedFile | null, DesignError>
  readonly keep: (input: {readonly file: string; readonly keyed: KeyedFile}) => Effect.Effect<void, DesignError>
}

export const MappingStore = Context.Service<MappingStore>('@conciv/plugin-design-experimental/services/MappingStore')
