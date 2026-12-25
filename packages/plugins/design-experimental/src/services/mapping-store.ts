import {Context, type Effect} from 'effect'
import type {ObservedRoute} from '../components/route-seeds.js'
import type {DesignError} from '../errors/errors.js'
import type {ComparabilityOutput} from '../store/checkout-machine.js'
import type {ReuseOutput} from '../store/code-machine.js'
import type {Concluded} from '../store/findings.js'
import type {RevisionTable, StoreSwept} from '../store/keeping.js'
import type {Mapping, Revision, Seen} from '../model/mapping.js'
import type {KeyedFile} from '../model/opening.js'
import type {RunFacts, RunScored} from '../model/run.js'
import type {Measurement} from '../page/measurement.js'
import type {Swept} from './images.js'
import type {Recorded} from '../store/readings.js'
import type {SeenNode, WidthInterval} from '../store/seen.js'
import type {
  AssetFacts,
  BallotFacts,
  Banded,
  Change,
  EdgeFacts,
  FindingFacts,
  ObservationFacts,
  Page,
  Query,
  StoredRun,
  UnexplainedFacts,
} from '../model/row.js'
import type {DesignRef} from '../tools/schemas.js'

export type MappingTarget = {readonly route: string; readonly design: DesignRef}

export type StoredFrame = {readonly design: DesignRef; readonly revision: Revision; readonly width: number}

export type MappingStore = {
  readonly read: (input: MappingTarget) => Effect.Effect<Mapping | null, DesignError>
  readonly designsFor: (route: string) => Effect.Effect<readonly DesignRef[], DesignError>
  readonly designOfRevision: (input: {
    readonly route: string
    readonly revision: Revision
  }) => Effect.Effect<DesignRef | null, DesignError>
  readonly observedRoutes: () => Effect.Effect<readonly ObservedRoute[], DesignError>
  readonly readFrames: (route: string) => Effect.Effect<readonly StoredFrame[], DesignError>
  readonly readBands: (
    input: MappingTarget & {readonly revision: Revision},
  ) => Effect.Effect<readonly WidthInterval[], DesignError>
  readonly write: (
    input: MappingTarget & {
      readonly mapping: Mapping
      readonly observation: string
      readonly interval?: WidthInterval
      readonly nodes: readonly SeenNode[]
      readonly run: RunFacts
      readonly said: Measurement | null
    },
  ) => Effect.Effect<Revision, DesignError>
  readonly recorded: (input: {readonly route: string}) => Effect.Effect<Recorded | null, DesignError>
  readonly sweepReadings: (input: {readonly plan: boolean}) => Effect.Effect<Swept, DesignError>
  readonly sweepKept: (input: {readonly plan: boolean}) => Effect.Effect<StoreSwept, DesignError>
  readonly reclaimedRows: (input: {
    readonly revision: Revision
    readonly of: RevisionTable
  }) => Effect.Effect<number | null, DesignError>
  readonly seen: (input: MappingTarget) => Effect.Effect<Seen, DesignError>
  readonly openings: (file: string) => Effect.Effect<KeyedFile | null, DesignError>
  readonly keep: (input: {readonly file: string; readonly keyed: KeyedFile}) => Effect.Effect<void, DesignError>
  readonly edgesWhere: (input: MappingTarget & Query) => Effect.Effect<Page<EdgeFacts>, DesignError>
  readonly ballotsWhere: (input: MappingTarget & Query) => Effect.Effect<Page<BallotFacts>, DesignError>
  readonly runsWhere: (input: MappingTarget & Query) => Effect.Effect<Page<StoredRun>, DesignError>
  readonly observationsWhere: (input: MappingTarget & Query) => Effect.Effect<Page<ObservationFacts>, DesignError>
  readonly assetsWhere: (input: MappingTarget & Query) => Effect.Effect<Page<AssetFacts>, DesignError>
  readonly findingsWhere: (input: MappingTarget & Query) => Effect.Effect<Page<FindingFacts>, DesignError>
  readonly unexplainedWhere: (input: MappingTarget & Query) => Effect.Effect<Page<UnexplainedFacts>, DesignError>
  readonly scored: (
    input: MappingTarget & {
      readonly revision: Revision
      readonly region: string
      readonly regionKeys: readonly string[]
      readonly pairs: number
      readonly readings: number
      readonly scored: RunScored
      readonly concluded: Concluded
    },
  ) => Effect.Effect<void, DesignError>
  readonly calibration: (
    input: MappingTarget & {readonly bands: readonly number[]; readonly revision?: Revision},
  ) => Effect.Effect<readonly Banded[], DesignError>
  readonly vouches: (input: {readonly revision: Revision}) => Effect.Effect<ReuseOutput, DesignError>
  readonly moved: (
    input: MappingTarget & {readonly from: Revision; readonly to: Revision},
  ) => Effect.Effect<{readonly changes: readonly Change[]; readonly comparability: ComparabilityOutput}, DesignError>
}

export const MappingStore = Context.Service<MappingStore>('@conciv/plugin-design-experimental/services/MappingStore')
