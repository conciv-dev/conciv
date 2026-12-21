import {join} from 'node:path'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Effect, Layer, type Schema} from 'effect'
import {componentsCatalogLayer, type ComponentStorage} from '../../src/components/components-catalog.js'
import {readRanking} from '../../src/components/ranking.js'
import {unseededRoutes} from '../../src/components/route-sources.js'
import {corpusDesignSourceLayer} from './corpus/design-source.js'
import {corpusMeasurerLayer} from './corpus/measurer.js'
import {nearestCandidates} from '../../src/pairing/candidates.js'
import {measuredScorer} from '../../src/pairing/scorer.js'
import {coverResidue} from '../../src/pairing/cover.js'
import {assignmentSolver} from '../../src/pairing/solver.js'
import {bandStabiliser} from '../../src/pairing/stabiliser.js'
import {Candidates} from '../../src/services/candidates.js'
import {KindMatchers} from '../../src/services/matchers.js'
import {ChosenStrategies} from '../../src/services/chosen.js'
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

export const corpusSettleServices = (input: {readonly project: string; readonly directory: string}) =>
  Layer.mergeAll(
    mappingStoreLayer(input.project).pipe(
      Layer.provideMerge(Layer.merge(storeDbLayer(join(input.directory, 'store')), celLayer)),
      Layer.provide(NodeFileSystem.layer),
    ),
    corpusDesignSourceLayer,
    corpusMeasurerLayer,
    componentsCatalogLayer({storage: heldStorage(), ranking: readRanking({}), routes: unseededRoutes}),
    Layer.succeed(KindMatchers)(testMatchers()),
    Layer.succeed(Candidates)(nearestCandidates),
    Layer.succeed(ScorerFactory)(measuredScorer),
    Layer.succeed(Solver)(assignmentSolver),
    Layer.succeed(Covers)({completions: [coverResidue]}),
    Layer.succeed(Stabiliser)(bandStabiliser),
    Layer.succeed(ChosenStrategies)({
      nearness: 'normalized-gaussian-wasserstein',
      assignment: 'jonker-volgenant',
      text: 'blind',
      structure: 'flat-assignment',
      naming: 'scored-label',
    }),
  )
