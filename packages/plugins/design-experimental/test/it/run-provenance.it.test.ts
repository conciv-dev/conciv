import * as NodeServices from '@effect/platform-node/NodeServices'
import {Effect, Layer} from 'effect'
import {describe, expect, it} from 'vitest'
import {reviveMapping} from '../../src/model/mapping.js'
import type {RunFacts} from '../../src/model/run.js'
import {MEASURED_BAND, MEASURED_TOLERANCES} from '../../src/pairing/tolerances.js'
import {MappingStore} from '../../src/services/mapping-store.js'
import {Cel, celLayer} from '../../src/store/cel.js'
import {mappingStoreLayer, storeDbLayer} from '../../src/store/mapping-store.js'
import {observationOfWidth} from '../../src/store/seen.js'
import {composedPairing} from '../utils/pairing.js'

describe('the strategies a stored run was settled by', () => {
  const ROUTE = '/pricing'

  const DESIGN = {file: 'pricing', node: '1:8'}

  const UNMEASURED = 0

  const WIDE = 1440

  const NARROW = 768

  const facts = (strategies: RunFacts['strategies']): RunFacts => ({
    strategies,
    tolerances: MEASURED_TOLERANCES,
    band: MEASURED_BAND,
    designHash: 'design-hash',
    pageHash: 'page-hash',
    timings: {designMs: UNMEASURED, measureMs: UNMEASURED, pairMs: UNMEASURED, totalMs: UNMEASURED},
    traceId: null,
    widthProbes: UNMEASURED,
  })

  const inStore = <A>(directory: string, use: (store: MappingStore) => Effect.Effect<A, unknown, Cel>): Promise<A> =>
    Effect.runPromise(
      Effect.gen(function* run() {
        const store = yield* MappingStore
        return yield* use(store)
      }).pipe(
        Effect.provide(
          mappingStoreLayer(directory).pipe(
            Layer.provideMerge(Layer.merge(storeDbLayer(directory), celLayer)),
            Layer.provide(NodeServices.layer),
          ),
        ),
        Effect.scoped,
      ),
    )

  it('writes the five strings the composition chose and answers them back through a runs query that can tell two strategies apart', async () => {
    const directory = `${process.env.TMPDIR ?? '/tmp'}/design-run-provenance-${String(process.pid)}`

    const [kept, baseline] = await Effect.runPromise(
      Effect.all([composedPairing(), composedPairing({assignment: [{use: 'greedy-nearest-first'}]})]),
    )

    const answered = await inStore(directory, (store) =>
      Effect.gen(function* written() {
        const write = (strategies: RunFacts['strategies'], observation: string) =>
          store.write({
            route: ROUTE,
            design: DESIGN,
            mapping: reviveMapping({edges: [], standings: [], revision: 'unwritten', fingerprints: null}),
            observation,
            nodes: [],
            run: facts(strategies),
            said: null,
          })
        yield* write(kept.chosen, observationOfWidth(WIDE))
        yield* write(baseline.chosen, observationOfWidth(NARROW))
        const all = yield* store.runsWhere({route: ROUTE, design: DESIGN})
        const greedy = yield* store.runsWhere({
          route: ROUTE,
          design: DESIGN,
          where: 'strategyAssignment == "greedy-nearest-first"',
        })
        return {all, greedy}
      }),
    )

    const [first] = answered.all.results

    expect(
      first === undefined
        ? null
        : {
            nearness: first.strategyNearness,
            assignment: first.strategyAssignment,
            text: first.strategyText,
            structure: first.strategyStructure,
            naming: first.strategyNaming,
          },
      'a stored run reports the five strings the composition chose, under the spellings design_query answers them in',
    ).toEqual(kept.chosen)

    expect(
      kept.chosen,
      'and those spellings are the ones the stored runs already carry, so a comparison across them keeps reading',
    ).toEqual({
      nearness: 'modal-centre-offset>normalized-gaussian-wasserstein',
      assignment: 'jonker-volgenant>minimum-weight-edge-cover',
      text: 'levels',
      structure: 'flat-assignment',
      naming: 'carried-spine',
    })

    expect(answered.all.total, 'both runs were written against the one target').toBe(2)
    expect(
      answered.greedy.results.map((row) => row.strategyAssignment),
      'and a reader can select the runs one strategy settled, which is what comparing two strategies reads',
    ).toEqual(['greedy-nearest-first'])
  })
})
