import {join} from 'node:path'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Layer} from 'effect'
import {corpusDesignSourceLayer} from '../../src/corpus/design-source.js'
import {corpusMeasurerLayer} from '../../src/corpus/measurer.js'
import {nearestCandidates} from '../../src/pairing/candidates.js'
import {measuredScorer} from '../../src/pairing/scorer.js'
import {assignmentSolver} from '../../src/pairing/solver.js'
import {bandStabiliser} from '../../src/pairing/stabiliser.js'
import {Candidates} from '../../src/services/candidates.js'
import {ChosenStrategies} from '../../src/services/chosen.js'
import {ScorerFactory} from '../../src/services/scorer.js'
import {Solver} from '../../src/services/solver.js'
import {Stabiliser} from '../../src/services/stabiliser.js'
import {celLayer} from '../../src/store/cel.js'
import {mappingStoreLayer, storeDbLayer} from '../../src/store/mapping-store.js'

export const corpusSettleServices = (input: {readonly project: string; readonly directory: string}) =>
  Layer.mergeAll(
    mappingStoreLayer(input.project).pipe(
      Layer.provideMerge(Layer.merge(storeDbLayer(join(input.directory, 'store')), celLayer)),
      Layer.provide(NodeFileSystem.layer),
    ),
    corpusDesignSourceLayer,
    corpusMeasurerLayer,
    Layer.succeed(Candidates)(nearestCandidates),
    Layer.succeed(ScorerFactory)(measuredScorer),
    Layer.succeed(Solver)(assignmentSolver),
    Layer.succeed(Stabiliser)(bandStabiliser),
    Layer.succeed(ChosenStrategies)({
      nearness: 'normalized-gaussian-wasserstein',
      assignment: 'jonker-volgenant',
      text: 'blind',
      structure: 'flat-assignment',
    }),
  )
