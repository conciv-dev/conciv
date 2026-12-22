import {join} from 'node:path'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Effect, Layer, type Schema} from 'effect'
import {componentsCatalogLayer, type ComponentStorage} from '../../src/components/components-catalog.js'
import {readRanking} from '../../src/components/ranking.js'
import {unseededRoutes} from '../../src/components/route-sources.js'
import {recordedDesignSourceLayer} from './corpus/design-source.js'
import {corpusMeasurerLayer} from './corpus/measurer.js'
import {recordedMeasurerLayer} from '../../src/measure/recorded-measurer.js'
import {nearestCandidates} from '../../src/pairing/candidates.js'
import {measuredScorer} from '../../src/pairing/scorer.js'
import {KEPT_TEXT} from '../../src/pairing/text.js'
import {coverResidue} from '../../src/pairing/cover.js'
import {assignmentSolver} from '../../src/pairing/solver.js'
import {bandStabiliser} from '../../src/pairing/stabiliser.js'
import {Candidates} from '../../src/services/candidates.js'
import {KindMatchers} from '../../src/services/matchers.js'
import {ChosenStrategies} from '../../src/services/chosen.js'
import type {Pairing} from '../../src/services/pair.js'
import {ScorerFactory} from '../../src/services/scorer.js'
import {Covers, Solver} from '../../src/services/solver.js'
import {Stabiliser} from '../../src/services/stabiliser.js'
import {celLayer} from '../../src/store/cel.js'
import {mappingStoreLayer, storeDbLayer} from '../../src/store/mapping-store.js'
import {testMatchers} from './matchers.js'

const heldStorage = (): ComponentStorage => {
  const held = new Map<string, Schema.Json>()
  return {
    get: (key) => Effect.sync(() => held.get(key)),
    set: (key, value) => Effect.sync(() => void held.set(key, value)),
  }
}

const corpusPairing = (): Pairing => ({
  matchers: testMatchers(),
  candidates: nearestCandidates,
  scorer: measuredScorer,
  solver: assignmentSolver,
  covers: [coverResidue],
  stabiliser: bandStabiliser,
})

const CORPUS_CHOSEN: ChosenStrategies = {
  nearness: 'normalized-gaussian-wasserstein',
  assignment: 'jonker-volgenant',
  text: KEPT_TEXT,
  structure: 'flat-assignment',
  naming: 'scored-label',
}

export const corpusSettleServices = (input: {
  readonly project: string
  readonly directory: string
  readonly pairing?: Pairing
  readonly chosen?: ChosenStrategies
  readonly pageFromStore?: boolean
}) => {
  const pairing = input.pairing ?? corpusPairing()
  const stored = mappingStoreLayer(input.project).pipe(
    Layer.provideMerge(Layer.merge(storeDbLayer(join(input.directory, 'store')), celLayer)),
    Layer.provide(NodeFileSystem.layer),
  )
  const measurer = input.pageFromStore === true ? recordedMeasurerLayer : corpusMeasurerLayer
  return Layer.mergeAll(
    measurer.pipe(Layer.provideMerge(stored)),
    recordedDesignSourceLayer.pipe(Layer.provideMerge(stored)),
    componentsCatalogLayer({storage: heldStorage(), ranking: readRanking({}), routes: unseededRoutes}),
    Layer.succeed(KindMatchers)(pairing.matchers),
    Layer.succeed(Candidates)(pairing.candidates),
    Layer.succeed(ScorerFactory)(pairing.scorer),
    Layer.succeed(Solver)(pairing.solver),
    Layer.succeed(Covers)({completions: pairing.covers}),
    Layer.succeed(Stabiliser)(pairing.stabiliser),
    Layer.succeed(ChosenStrategies)(input.chosen ?? CORPUS_CHOSEN),
  )
}
