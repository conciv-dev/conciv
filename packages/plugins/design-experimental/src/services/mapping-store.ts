import {Context, type Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {Mapping} from '../model/mapping.js'
import type {KeyedFile} from '../model/opening.js'
import type {BallotFacts, Banded, Change, EdgeFacts, Page, Query} from '../model/row.js'
import type {DesignRef} from '../tools/schemas.js'

export type MappingTarget = {readonly route: string; readonly design: DesignRef}

export type MappingStore = {
  readonly read: (input: MappingTarget) => Effect.Effect<Mapping | null, DesignError>
  readonly designFor: (route: string) => Effect.Effect<DesignRef | null, DesignError>
  readonly write: (input: MappingTarget & {readonly mapping: Mapping}) => Effect.Effect<void, DesignError>
  readonly openings: (file: string) => Effect.Effect<KeyedFile | null, DesignError>
  readonly keep: (input: {readonly file: string; readonly keyed: KeyedFile}) => Effect.Effect<void, DesignError>
  readonly edgesWhere: (input: MappingTarget & Query) => Effect.Effect<Page<EdgeFacts>, DesignError>
  readonly ballotsWhere: (input: MappingTarget & Query) => Effect.Effect<Page<BallotFacts>, DesignError>
  readonly calibration: (
    input: MappingTarget & {readonly bands: readonly number[]; readonly revision?: number},
  ) => Effect.Effect<readonly Banded[], DesignError>
  readonly moved: (
    input: MappingTarget & {readonly from: number; readonly to: number},
  ) => Effect.Effect<readonly Change[], DesignError>
}

export const MappingStore = Context.Service<MappingStore>('@conciv/plugin-design-experimental/services/MappingStore')
