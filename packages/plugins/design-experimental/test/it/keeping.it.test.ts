import {execFileSync} from 'node:child_process'
import {writeFileSync} from 'node:fs'
import {join} from 'node:path'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Effect, Layer} from 'effect'
import {TestClock} from 'effect/testing'
import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {designErrors} from '../../src/errors/errors.js'
import type {FigmaApi} from '../../src/figma/figma-api.js'
import type {FigmaNodesDocument} from '../../src/figma/figma-schema.js'
import type {Edge} from '../../src/model/edge.js'
import {edgeStanding, reviveMapping, type Mapping, type Revision, type StandingEntry} from '../../src/model/mapping.js'
import type {RunFacts} from '../../src/model/run.js'
import {MEASURED_BAND, MEASURED_TOLERANCES} from '../../src/pairing/tolerances.js'
import {MappingStore} from '../../src/services/mapping-store.js'
import {celLayer} from '../../src/store/cel.js'
import {DESIGN_STORE_DOOR, readDesignThroughStore} from '../../src/store/design-cache.js'
import {mappingStoreLayer, StoreDb, storeDbLayer} from '../../src/store/mapping-store.js'
import type {SeenNode} from '../../src/store/seen.js'
import {QueryOutputSchema} from '../../src/tools/design-query.js'

describe('the store keeps what a month of runs needs', () => {
  const TARGET = {route: '/pricing', design: {file: 'FILE', node: '1:2'}}

  const RUN_NEVER_WRITTEN = '9999'

  const PAIR: Edge = {
    kind: 'fom-dom',
    left: {model: 'fom', key: 'a'},
    right: {model: 'dom', key: '1'},
    relation: 'equivalent',
    reason: {
      by: 'vote',
      ballots: [{candidate: {model: 'dom', key: '1'}, score: {total: 2, terms: {structure: 2}}, chosen: true}],
    },
    confidence: 0.9,
    margin: 0.8,
    pinned: false,
    moved: null,
  }

  const STANDING: StandingEntry = {at: edgeStanding(PAIR), standing: {state: 'matched', edge: PAIR, runs: 1}}

  const MAPPING: Mapping = reviveMapping({edges: [PAIR], standings: [STANDING], revision: 'r1', fingerprints: null})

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

  const wrote = (store: MappingStore) =>
    store.write({
      ...TARGET,
      mapping: MAPPING,
      observation: 'w1280',
      nodes: [node('fom', 'a'), node('dom', '1')],
      run: RUN,
      said: null,
    })

  const runsWritten = (store: MappingStore, howMany: number): Effect.Effect<readonly Revision[], never> =>
    Effect.forEach(Array.from({length: howMany}), () => wrote(store)).pipe(Effect.orDie)

  const inStore = <Value>(
    name: string,
    project: string,
    use: (store: MappingStore, db: Effect.Success<typeof StoreDb>) => Effect.Effect<Value, unknown>,
  ) =>
    Effect.runPromise(
      Effect.all([MappingStore, StoreDb]).pipe(
        Effect.flatMap(([store, db]) => use(store, db)),
        Effect.provide(
          mappingStoreLayer(project).pipe(
            Layer.provideMerge(Layer.merge(storeDbLayer(join(tempDir(name), 'store')), celLayer)),
            Layer.provide(NodeFileSystem.layer),
          ),
        ),
        Effect.provide(NodeFileSystem.layer),
        Effect.provide(TestClock.layer()),
        Effect.scoped,
        Effect.orDie,
      ) as Effect.Effect<Value>,
    )

  const A_DAY_AND_A_HALF = 129_600_000

  const BALLOT_REVISIONS = 6

  const OBSERVATION_REVISIONS = 9

  it('reclaims the ballots of a revision no kept run names, keeps the newest, and says the reclaimed one was reclaimed', async () => {
    const found = await inStore('keeping-ballots-', '/repo', (store) =>
      Effect.gen(function* () {
        const revisions = yield* runsWritten(store, BALLOT_REVISIONS)
        const [oldest] = revisions
        const newest = revisions[revisions.length - 1] ?? ''
        yield* TestClock.adjust(A_DAY_AND_A_HALF)
        const planned = yield* store.sweepKept({plan: true})
        const untouched = yield* store.ballotsWhere({...TARGET, revision: oldest})
        const swept = yield* store.sweepKept({plan: false})
        const gone = yield* store.ballotsWhere({...TARGET, revision: oldest})
        const kept = yield* store.ballotsWhere({...TARGET, revision: newest})
        return {
          planned,
          swept,
          untouched: untouched.total,
          gone: gone.total,
          kept: kept.total,
          reclaimed: yield* store.reclaimedRows({revision: oldest ?? '', of: 'ballots'}),
          keptReclaimed: yield* store.reclaimedRows({revision: newest, of: 'ballots'}),
          never: yield* store.reclaimedRows({revision: RUN_NEVER_WRITTEN, of: 'ballots'}),
          oldest,
        }
      }),
    )

    expect(found.planned.ballots.took).toEqual([found.oldest])
    expect(found.planned.ballots.plan).toBe(true)
    expect(found.untouched).toBeGreaterThan(0)
    expect(found.swept.ballots.took).toEqual([found.oldest])
    expect(found.gone).toBe(0)
    expect(found.kept).toBeGreaterThan(0)
    expect(found.reclaimed).toBe(A_DAY_AND_A_HALF)
    expect(found.keptReclaimed).toBeNull()
    expect(found.never).toBeNull()
    expect(QueryOutputSchema.safeParse({results: [], total: 0, next: null, reclaimed: found.reclaimed}).success).toBe(
      true,
    )
  })

  it('reclaims the observations of a revision no kept run names and keeps the sightings the newest runs carry over', async () => {
    const found = await inStore('keeping-observations-', '/repo', (store) =>
      Effect.gen(function* () {
        const revisions = yield* runsWritten(store, OBSERVATION_REVISIONS)
        const [oldest] = revisions
        const newest = revisions[revisions.length - 1] ?? ''
        yield* TestClock.adjust(A_DAY_AND_A_HALF)
        const swept = yield* store.sweepKept({plan: false})
        const gone = yield* store.observationsWhere({...TARGET, revision: oldest})
        const kept = yield* store.observationsWhere({...TARGET, revision: newest})
        const covered = yield* store.observationsWhere({...TARGET, width: 1280})
        return {
          swept,
          gone: gone.total,
          kept: kept.total,
          covered: covered.total,
          reclaimed: yield* store.reclaimedRows({revision: oldest ?? '', of: 'observations'}),
          keptReclaimed: yield* store.reclaimedRows({revision: newest, of: 'observations'}),
          oldest,
        }
      }),
    )

    expect(found.swept.observations.took).toEqual([found.oldest])
    expect(found.gone).toBe(0)
    expect(found.kept).toBeGreaterThan(0)
    expect(found.covered).toBeGreaterThan(0)
    expect(found.reclaimed).toBe(A_DAY_AND_A_HALF)
    expect(found.keptReclaimed).toBeNull()
  })

  it('reclaims a design no target still names and says the store held one rather than answering nothing', async () => {
    const DESIGN = {file: 'FILE', node: '9:9'}
    const document: FigmaNodesDocument = {
      nodes: {
        '9:9': {
          document: {
            id: '9:9',
            name: 'Card',
            type: 'FRAME',
            absoluteBoundingBox: {x: 0, y: 0, width: 100, height: 50},
            children: [],
          },
        },
      },
    }
    const versions = {asked: 0}
    const api: FigmaApi = {
      version: () =>
        versions.asked++ === 0
          ? Effect.succeed('v1')
          : Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: 'the Figma version call'})),
      image: () => Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: 'no image was asked for'})),
      nodes: () => Effect.succeed({document, render: 'v1'}),
    }
    const found = await inStore('keeping-designs-', '/repo', (store, db) =>
      Effect.gen(function* () {
        const first = yield* readDesignThroughStore({api, db, ref: DESIGN})
        yield* TestClock.adjust(A_DAY_AND_A_HALF)
        const swept = yield* store.sweepKept({plan: false})
        const again = yield* readDesignThroughStore({api, db, ref: DESIGN})
        return {first, swept, again}
      }),
    )

    expect(found.first.unreached).toEqual([])
    expect(found.swept.designs.took.length).toBe(1)
    expect(found.swept.designs.bytes).toBeGreaterThan(0)
    expect(found.again.unreached).toEqual([
      {door: DESIGN_STORE_DOOR, reason: `it was reclaimed by the sweep at ${String(A_DAY_AND_A_HALF)}`},
    ])
  })

  const committed = (root: string) => {
    const run = (args: readonly string[]) => execFileSync('git', [...args], {cwd: root, encoding: 'utf8'})
    run(['init', '--initial-branch=main'])
    run(['config', 'user.email', 'lane@example.test'])
    run(['config', 'user.name', 'Lane'])
    writeFileSync(join(root, 'page.tsx'), 'export const Page = () => null\n')
    run(['add', '.'])
    run(['commit', '-m', 'the page the design is paired against'])
    return run(['rev-parse', 'HEAD']).trim()
  }

  it('makes two runs of one clean tree comparable and names the uncommitted changes that make a third incomparable', async () => {
    const root = tempDir('keeping-checkout-')
    const head = committed(root)
    const found = await inStore('keeping-checkout-store-', root, (store) =>
      Effect.gen(function* () {
        const baseline = yield* wrote(store)
        const after = yield* wrote(store)
        const clean = yield* store.moved({...TARGET, from: baseline, to: after})
        writeFileSync(join(root, 'page.tsx'), 'export const Page = () => <div />\n')
        const dirty = yield* wrote(store)
        const apart = yield* store.moved({...TARGET, from: after, to: dirty})
        const rows = yield* store.runsWhere({...TARGET, revision: dirty})
        return {clean, apart, rows, baseline, after, dirty}
      }),
    )

    expect(found.clean.comparability.state).toBe('comparable')
    expect(found.clean.comparability).toMatchObject({head})
    expect(found.apart.comparability.state).toBe('incomparable')
    expect(found.apart.comparability).toMatchObject({
      why: [`run ${found.dirty} was measured against uncommitted changes`],
    })
    expect(found.rows.results.map((row) => [row.head, row.branch, row.dirty, row.treeUnread])).toEqual([
      [head, 'main', true, null],
    ])
    expect(new Set(found.rows.results.map((row) => row.checkout)).size).toBe(1)
  })
})
