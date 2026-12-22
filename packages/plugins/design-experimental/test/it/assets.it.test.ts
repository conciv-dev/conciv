import {join} from 'node:path'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Effect, Layer} from 'effect'
import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {edgeStanding, reviveMapping, type Mapping, type StandingEntry} from '../../src/model/mapping.js'
import type {Edge} from '../../src/model/edge.js'
import type {RunFacts} from '../../src/model/run.js'
import type {SeenNode} from '../../src/store/seen.js'
import {MEASURED_BAND, MEASURED_TOLERANCES} from '../../src/pairing/tolerances.js'
import {celLayer} from '../../src/store/cel.js'
import {mappingStoreLayer, StoreDb, storeDbLayer} from '../../src/store/mapping-store.js'
import {assets, images} from '../../src/store/store-schema.js'
import {MappingStore} from '../../src/services/mapping-store.js'
import {QueryOutputSchema} from '../../src/tools/design-query.js'

describe('the pictures a run kept', () => {
  const PROJECT = '/repo'

  const TARGET = {route: '/pricing', design: {file: 'FILE', node: '1:2'}}

  const RUN_NEVER_WRITTEN = '9999'

  const REGION = 'a'

  const PAIR: Edge = {
    kind: 'fom-dom',
    left: {model: 'fom', key: 'a'},
    right: {model: 'dom', key: '1'},
    relation: 'equivalent',
    reason: {by: 'vote', ballots: []},
    confidence: 0.9,
    margin: 0.8,
    pinned: false,
    moved: null,
  }

  const STANDING: StandingEntry = {at: edgeStanding(PAIR), standing: {state: 'matched', edge: PAIR, runs: 1}}

  const MAPPING: Mapping = reviveMapping({
    edges: [PAIR],
    standings: [STANDING],
    revision: 'r1',
    fingerprints: null,
  })

  const node = (model: SeenNode['model'], key: string): SeenNode => ({
    model,
    key,
    parentKey: null,
    name: key,
    box: {x: 0, y: 0, w: 10, h: 10},
    text: null,
    fingerprint: null,
    appearance: null,
    unitKey: null,
  })

  const RUN: RunFacts = {
    strategies: {
      nearness: 'normalized-gaussian-wasserstein',
      assignment: 'jonker-volgenant',
      text: 'blind',
      structure: 'flat-assignment',
      naming: 'scored-label',
    },
    tolerances: MEASURED_TOLERANCES,
    band: MEASURED_BAND,
    designHash: 'design-hash',
    pageHash: 'page-hash',
    timings: {designMs: 1, measureMs: 2, pairMs: 3, totalMs: 6},
    traceId: 'trace',
    widthProbes: 4,
  }

  const inTemporaryStore = <Value>(
    use: (store: MappingStore, db: Effect.Success<typeof StoreDb>) => Effect.Effect<Value, unknown>,
  ) => {
    const directory = tempDir('design-assets-')
    const layer = mappingStoreLayer(PROJECT).pipe(
      Layer.provideMerge(Layer.merge(storeDbLayer(join(directory, 'store')), celLayer)),
      Layer.provide(NodeFileSystem.layer),
    )
    return Effect.runPromise(
      Effect.all([MappingStore, StoreDb]).pipe(
        Effect.flatMap(([store, db]) => use(store, db)),
        Effect.provide(layer),
        Effect.scoped,
      ) as Effect.Effect<Value>,
    )
  }

  it('answers them by the run that made them, and says a reclaimed one was reclaimed rather than answering nothing', async () => {
    const found = await inTemporaryStore((store, db) =>
      Effect.gen(function* () {
        const revision = yield* store.write({
          ...TARGET,
          mapping: MAPPING,
          observation: 'w1280',
          nodes: [node('fom', 'a'), node('dom', '1')],
          run: RUN,
          said: null,
        })
        const run = Number.parseInt(revision, 10)
        yield* db.insert(images).values([
          {digest: 'page-digest', bytes: 11, width: 4, height: 4, reclaimed: null, at: 10},
          {digest: 'design-digest', bytes: 22, width: 4, height: 4, reclaimed: 99, at: 10},
        ])
        yield* db.insert(assets).values([
          {digest: 'page-digest', role: 'page', run, region: REGION, at: 10, reclaimed: null},
          {digest: 'design-digest', role: 'design', run, region: REGION, at: 10, reclaimed: 99},
        ])
        const all = yield* store.assetsWhere({...TARGET, sort: [{field: 'role', dir: 'asc'}]})
        const page = yield* store.assetsWhere({...TARGET, where: 'role == "page"'})
        const elsewhere = yield* store.assetsWhere({...TARGET, revision: RUN_NEVER_WRITTEN})
        return {all, page, elsewhere, revision}
      }),
    )
    expect(found.all.results.map((row) => [row.role, row.digest, row.bytes, row.reclaimed])).toEqual([
      ['design', 'design-digest', 22, 99],
      ['page', 'page-digest', 11, null],
    ])
    expect(found.all.results.map((row) => [row.revision, row.region])).toEqual([
      [found.revision, REGION],
      [found.revision, REGION],
    ])
    expect(found.page.total).toBe(1)
    expect(found.elsewhere.results).toEqual([])
    expect(
      QueryOutputSchema.safeParse({results: found.all.results, total: found.all.total, next: found.all.next}).success,
    ).toBe(true)
  })
})
