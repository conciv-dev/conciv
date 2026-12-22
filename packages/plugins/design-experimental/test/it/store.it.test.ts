import {readdirSync} from 'node:fs'
import {join} from 'node:path'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {count, eq} from 'drizzle-orm'
import {Effect, Exit, Layer} from 'effect'
import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {SOLVED_KIND, type Ballot, type Edge} from '../../src/model/edge.js'
import {readAppearance} from '../../src/model/appearance.js'
import type {CssomNode} from '../../src/model/nodes.js'
import type {Tree} from '../../src/model/tree.js'
import {
  contentMoved,
  edgeStanding,
  mappingOfKind,
  persistMapping,
  readPairedFingerprints,
  reviveMapping,
  type Mapping,
  type StandingEntry,
} from '../../src/model/mapping.js'
import type {Ref} from '../../src/model/ref.js'
import type {RunFacts, RunScored} from '../../src/model/run.js'
import {MEASURED_BAND, MEASURED_TOLERANCES} from '../../src/pairing/tolerances.js'
import {celLayer} from '../../src/store/cel.js'
import {mappingStoreLayer, StoreDb, storeDbLayer} from '../../src/store/mapping-store.js'
import {objectId} from '../../src/store/objects.js'
import {observationOfWidth, type SeenNode, type WidthInterval} from '../../src/store/seen.js'
import {ballots, edges, objects, observations, runs, settings} from '../../src/store/store-schema.js'
import {SessionId} from '@conciv/protocol/schema/session-id'
import {GET_DEADLINE, PAGE_WIDTHS} from '../../src/pairing/tolerances.js'
import {settleTarget} from '../../src/pairing/settle.js'
import {corpusSettleServices} from '../utils/corpus-settle.js'
import {MappingStore} from '../../src/services/mapping-store.js'
import {QueryOutputSchema} from '../../src/tools/design-query.js'

describe('the mapping the store keeps', () => {
  const PROJECT = '/repo'

  const TARGET = {route: '/pricing', design: {file: 'FILE', node: '1:2'}}

  const OBSERVATION = 'w1280'

  const OBSERVED_WIDTH = 1280

  const RUN_NEVER_WRITTEN = 9999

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

  const ballot = (key: string, score: number, chosen: boolean): Ballot => ({
    candidate: {model: 'dom', key},
    score: {total: score, terms: {structure: score}},
    chosen,
  })

  const pair = (input: {
    readonly left: string
    readonly right: string
    readonly margin: number
    readonly ballots: readonly Ballot[]
    readonly relation?: Edge['relation']
  }): Edge => ({
    kind: 'fom-dom',
    left: {model: 'fom', key: input.left},
    right: {model: 'dom', key: input.right},
    relation: input.relation ?? 'equivalent',
    reason: {by: 'vote', ballots: [...input.ballots]},
    confidence: 0.9,
    margin: input.margin,
    pinned: false,
    moved: null,
  })

  const WIDE = pair({left: 'a', right: '1', margin: 0.8, ballots: [ballot('1', 2, true), ballot('9', 1, false)]})

  const THIN = pair({left: 'b', right: '2', margin: 0.05, ballots: [ballot('2', 1.1, true), ballot('8', 1, false)]})

  const GONE = pair({left: 'c', right: '3', margin: 0.7, ballots: []})

  const WRAPPER = pair({left: 'a', right: '5', margin: 0.6, ballots: [], relation: 'contains'})

  const ORPHAN: Ref = {model: 'fom', key: 'd'}

  const held = (edge: Edge, seen: number): StandingEntry => ({
    at: edgeStanding(edge),
    standing: {state: 'matched', edge, runs: seen},
  })

  const standings: readonly StandingEntry[] = [
    held(WIDE, 3),
    {at: edgeStanding(THIN), standing: {state: 'tentative', edge: THIN, runs: 1}},
    {at: edgeStanding(GONE), standing: {state: 'lost', was: GONE, missing: 2}},
    {
      at: {kind: 'fom-dom', left: ORPHAN, right: null},
      standing: {state: 'orphan', tried: [ballot('7', 0.2, false)], unseparated: null},
    },
  ]

  const MAPPING: Mapping = reviveMapping({edges: [WIDE, THIN], standings, revision: 'r1', fingerprints: null})

  const ONE_PAIR: Mapping = reviveMapping({
    edges: [WIDE],
    standings: [held(WIDE, 3)],
    revision: 'r1',
    fingerprints: null,
  })

  const seenNode = (
    model: SeenNode['model'],
    key: string,
    fingerprint: string | null,
    appearance: string | null = null,
  ): SeenNode => ({
    model,
    key,
    parentKey: null,
    name: key,
    box: {x: 0, y: 0, w: 10, h: 10},
    text: null,
    fingerprint,
    appearance,
    unitKey: null,
  })

  const NODES: readonly SeenNode[] = [
    seenNode('fom', 'a', 'fa'),
    seenNode('fom', 'b', 'fb'),
    seenNode('dom', '1', 'd1'),
    seenNode('dom', '2', 'd2'),
  ]

  const MOVED_NODES: readonly SeenNode[] = [
    seenNode('fom', 'a', 'fa'),
    seenNode('fom', 'b', 'fb'),
    seenNode('dom', '1', 'd1'),
    {...seenNode('dom', '2', 'd2-padded'), box: {x: 0, y: 0, w: 40, h: 10}},
  ]

  const wrote = (mapping: Mapping, nodes: readonly SeenNode[] = NODES) => ({
    ...TARGET,
    mapping,
    observation: OBSERVATION,
    nodes,
    run: RUN,
  })

  const moveThin = (): Mapping => {
    const moved = {...THIN, right: {model: 'dom' as const, key: '4'}, margin: 0.6}
    return reviveMapping({
      edges: [WIDE, moved],
      standings: [held(WIDE, 4), held(moved, 1)],
      revision: 'r2',
      fingerprints: null,
    })
  }

  const inTemporaryStore = <Value>(
    use: (store: MappingStore, db: Effect.Success<typeof StoreDb>) => Effect.Effect<Value, unknown>,
  ) => {
    const directory = tempDir('design-store-')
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

  it('keeps a stamped com-dom edge beside the pairs it was written with, and reads it back with its standing', async () => {
    const placement: Edge = {
      kind: 'com-dom',
      left: {model: 'com', key: '/aBcD'},
      right: {model: 'dom', key: '1'},
      relation: 'equivalent',
      reason: {by: 'stamp'},
      confidence: 1,
      margin: 1,
      pinned: false,
      moved: null,
    }
    const alongside = reviveMapping({
      edges: [WIDE, placement],
      standings: [held(WIDE, 3), held(placement, 1)],
      revision: 'r1',
      fingerprints: null,
    })
    const read = await inTemporaryStore((store, db) =>
      Effect.gen(function* () {
        yield* store.write(wrote(alongside, [...NODES, seenNode('com', '/aBcD', null)]))
        const back = yield* store.read(TARGET)
        const anchors = yield* db.select({model: objects.model, key: objects.key}).from(objects)
        return {
          stamped: back?.edges.filter((edge) => edge.kind === 'com-dom') ?? [],
          standing: back?.at(edgeStanding(placement)) ?? null,
          com: anchors.flatMap((one) => (one.model === 'com' ? [one.key] : [])),
        }
      }),
    )

    expect(read.stamped).toEqual([placement])
    expect(read.standing).toEqual({state: 'matched', edge: placement, runs: 1})
    expect(read.com).toEqual(['/aBcD'])
  })

  const inSharedStore = <Value>(
    use: (input: {
      readonly writer: MappingStore
      readonly reader: MappingStore
      readonly directory: string
    }) => Effect.Effect<Value, unknown>,
  ) => {
    const directory = join(tempDir('design-shared-'), 'store')
    const opened = () =>
      mappingStoreLayer(PROJECT).pipe(
        Layer.provideMerge(Layer.merge(storeDbLayer(directory), celLayer)),
        Layer.provide(NodeFileSystem.layer),
      )
    return Effect.runPromise(
      MappingStore.pipe(
        Effect.flatMap((writer) =>
          MappingStore.pipe(
            Effect.flatMap((reader) => use({writer, reader, directory})),
            Effect.provide(opened()),
          ),
        ),
        Effect.provide(opened()),
        Effect.scoped,
      ) as Effect.Effect<Value>,
    )
  }

  it('gives back every standing it was written, and nothing before a write', async () => {
    const read = await inTemporaryStore((store) =>
      Effect.gen(function* () {
        const empty = yield* store.read(TARGET)
        const revision = yield* store.write(wrote(MAPPING))
        const kept = yield* store.read(TARGET)
        const misplaced = reviveMapping({
          edges: [WIDE],
          standings: [{at: edgeStanding(THIN), standing: {state: 'matched', edge: WIDE, runs: 1}}],
          revision: 'r2',
          fingerprints: null,
        })
        const refused = yield* Effect.exit(store.write(wrote(misplaced)))
        return {empty, revision, kept: kept === null ? null : persistMapping(kept), failed: Exit.isFailure(refused)}
      }),
    )
    expect(read.empty).toBeNull()
    expect(read.revision).toBe('1')
    expect(read.kept).toEqual({...persistMapping(MAPPING), revision: read.revision})
    expect(read.failed).toBe(true)
  })

  it('keeps a node under the object id its model and key derive, names the object from its edges, and reads the fingerprint it saw back', async () => {
    const kept = await inTemporaryStore((store, db) =>
      Effect.gen(function* () {
        yield* store.write(wrote(MAPPING))
        const rows = yield* db.select().from(objects)
        const sightings = yield* db
          .select()
          .from(observations)
          .where(eq(observations.object, objectId({target: {project: PROJECT, ...TARGET}, model: 'dom', key: '1'})))
        const edgeRows = yield* db
          .select()
          .from(edges)
          .where(eq(edges.leftObject, objectId({target: {project: PROJECT, ...TARGET}, model: 'fom', key: 'a'})))
        return {rows, sightings, edgeRows, seen: yield* store.seen(TARGET)}
      }),
    )
    const derived = objectId({target: {project: PROJECT, ...TARGET}, model: 'dom', key: '1'})

    expect(kept.rows.map((row) => `${row.model}:${row.key}`).toSorted()).toEqual([
      'dom:1',
      'dom:2',
      'dom:3',
      'fom:a',
      'fom:b',
      'fom:c',
      'fom:d',
    ])
    expect(kept.sightings.map((row) => [row.width, row.fingerprint, row.boxW])).toEqual([[OBSERVED_WIDTH, 'd1', 10]])
    expect(kept.edgeRows.map((row) => row.rightObject)).toEqual([derived])
    expect(kept.seen['dom:1']).toBe('d1')
  })

  it('names the same objects on a second revision and ages the standing instead of starting it over', async () => {
    const twice = await inTemporaryStore((store, db) =>
      Effect.gen(function* () {
        const once = yield* store.write(wrote(MAPPING))
        const first = yield* db.select().from(objects).where(eq(objects.key, 'a'))
        const again = yield* store.write(wrote(MAPPING))
        const second = yield* db.select().from(objects).where(eq(objects.key, 'a'))
        const rows = yield* db
          .select()
          .from(edges)
          .where(eq(edges.leftObject, objectId({target: {project: PROJECT, ...TARGET}, model: 'fom', key: 'a'})))
          .orderBy(edges.seq)
        const runRows = yield* db.select().from(runs).orderBy(runs.id)
        const settingsRows = yield* db.select().from(settings)
        return {once, again, first, second, rows, runRows, settingsRows}
      }),
    )

    expect([twice.once, twice.again]).toEqual(['1', '2'])
    expect(twice.second).toHaveLength(1)
    expect(twice.second[0]?.id).toBe(twice.first[0]?.id)
    expect(twice.second[0]?.firstSeen).toBe(twice.first[0]?.firstSeen)
    expect(twice.rows.map((row) => [String(row.revision), row.leftObject, row.rightObject])).toEqual([
      [twice.once, twice.first[0]?.id, twice.rows[0]?.rightObject],
      [twice.again, twice.first[0]?.id, twice.rows[0]?.rightObject],
    ])
    expect(twice.settingsRows.map((row) => row.nearness)).toEqual([RUN.strategies.nearness])
    expect(twice.runRows.map((row) => [String(row.id), row.settings, row.traceId, row.totalMs])).toEqual([
      [twice.once, twice.settingsRows[0]?.id, 'trace', 6],
      [twice.again, twice.settingsRows[0]?.id, 'trace', 6],
    ])
  })

  it('keeps both partners of one design node, each with its own standing and relation', async () => {
    const both = await inTemporaryStore((store) =>
      Effect.gen(function* () {
        const mapping = reviveMapping({
          edges: [WIDE, WRAPPER],
          standings: [
            held(WIDE, 1),
            {at: edgeStanding(WRAPPER), standing: {state: 'tentative', edge: WRAPPER, runs: 1}},
          ],
          revision: 'r1',
          fingerprints: null,
        })
        yield* store.write(wrote(mapping))
        const read = yield* store.read(TARGET)
        return read === null ? null : persistMapping(read)
      }),
    )

    expect(both?.edges.map((edge) => [edge.left.key, edge.right.key, edge.relation])).toEqual([
      ['a', '1', 'equivalent'],
      ['a', '5', 'contains'],
    ])
    expect(both?.standings.map((entry) => [entry.at.right?.key ?? null, entry.standing.state])).toEqual([
      ['1', 'matched'],
      ['5', 'tentative'],
    ])
  })

  it('records each candidate of a design node once, whether the run both refused it and voted on it or kept a partner it lost, and keeps the band test that refused a pair with the reading it was refused on', async () => {
    const UNSEPARATED = {failed: ['confidence', 'margin'] as const, confidence: 0.21, margin: 0.04}

    const cast = await inTemporaryStore((store, db) =>
      Effect.gen(function* () {
        const dropped = pair({
          left: 'b',
          right: '8',
          margin: 0.4,
          ballots: [ballot('8', 1, true), ballot('2', 0.9, false)],
        })
        const mapping = reviveMapping({
          edges: [WIDE, THIN],
          standings: [
            held(WIDE, 3),
            {at: edgeStanding(THIN), standing: {state: 'tentative', edge: THIN, runs: 1}},
            {at: edgeStanding(dropped), standing: {state: 'lost', was: dropped, missing: 1}},
            {
              at: {kind: 'fom-dom', left: WIDE.left, right: null},
              standing: {state: 'orphan', tried: [ballot('9', 1, false)], unseparated: UNSEPARATED},
            },
          ],
          revision: 'r1',
          fingerprints: null,
        })
        const written = yield* Effect.exit(store.write(wrote(mapping)))
        const rows = yield* db.select().from(ballots).orderBy(ballots.seq)
        const refused = yield* db.select().from(edges).where(eq(edges.state, 'orphan'))
        const read = yield* store.read(TARGET)
        return {failed: Exit.isFailure(written), rows, refused, read}
      }),
    )

    expect(cast.failed).toBe(false)
    expect(cast.rows.map((row) => [row.leftKey, row.candidateKey, row.chosen])).toEqual([
      ['a', '1', true],
      ['a', '9', false],
      ['b', '2', true],
      ['b', '8', false],
    ])
    expect(
      cast.refused.map((row) => [row.refusedTests, row.refusedConfidence, row.refusedMargin]),
      'the row that holds no edge is the row that holds the reading the band refused',
    ).toEqual([[['confidence', 'margin'], UNSEPARATED.confidence, UNSEPARATED.margin]])

    const standing = cast.read?.at({kind: 'fom-dom', left: WIDE.left, right: null}) ?? null

    expect(
      standing !== null && standing.state === 'orphan' ? standing.unseparated : null,
      'a run that reads the mapping back learns which test the pair failed, not only that it was refused',
    ).toEqual(UNSEPARATED)
  })

  it('refuses a mapping that casts the same candidate twice for one design node', async () => {
    const twice = await inTemporaryStore((store, db) =>
      Effect.gen(function* () {
        const doubled = pair({
          left: 'e',
          right: '6',
          margin: 0.5,
          ballots: [ballot('6', 1, true), ballot('6', 0.4, false)],
        })
        const written = yield* Effect.exit(
          store.write(
            wrote(reviveMapping({edges: [doubled], standings: [held(doubled, 1)], revision: 'r1', fingerprints: null})),
          ),
        )
        return {failed: Exit.isFailure(written), rows: yield* db.select().from(ballots)}
      }),
    )

    expect(twice.failed).toBe(true)
    expect(twice.rows).toEqual([])
  })

  it('keeps the openings of a file whole, and rewrites them in place', async () => {
    const read = await inTemporaryStore((store) =>
      Effect.gen(function* () {
        const absent = yield* store.openings('src/app.tsx')
        const opening = {
          key: 'k1',
          tag: 'Card',
          text: '<Card>',
          props: [],
          source: {specifier: '@acme/ui', pkg: '@acme/ui', version: '2.1.0'},
        }
        const keyed = {file: 'src/app.tsx', openings: {12: opening}}
        yield* store.keep({file: keyed.file, keyed})
        const first = yield* store.openings('src/app.tsx')
        yield* store.keep({file: keyed.file, keyed: {file: keyed.file, openings: {}}})
        return {absent, first, second: yield* store.openings('src/app.tsx')}
      }),
    )
    expect(read.absent).toBeNull()
    expect(read.first).toEqual({
      file: 'src/app.tsx',
      openings: {
        12: {
          key: 'k1',
          tag: 'Card',
          text: '<Card>',
          props: [],
          source: {specifier: '@acme/ui', pkg: '@acme/ui', version: '2.1.0'},
        },
      },
    })
    expect(read.second).toEqual({file: 'src/app.tsx', openings: {}})
  })

  it('selects the thin pairs a predicate names, and refuses nothing for a row that lacks the field', async () => {
    const found = await inTemporaryStore((store) =>
      Effect.gen(function* () {
        yield* store.write(wrote(MAPPING))
        const thin = yield* store.edgesWhere({...TARGET, where: 'margin < 0.1'})
        const sorted = yield* store.edgesWhere({...TARGET, sort: [{field: 'margin', dir: 'desc'}], limit: 1})
        const all = yield* store.edgesWhere({...TARGET})
        const tried = yield* store.ballotsWhere({...TARGET, where: 'leftKey == "d"'})
        const grepped = yield* store.edgesWhere({...TARGET, grep: 'orphan'})
        return {thin, sorted, all, tried, grepped}
      }),
    )
    expect(found.thin.results.map((row) => row.leftKey)).toEqual(['b'])
    expect(found.sorted.results.map((row) => row.leftKey)).toEqual(['a'])
    expect(found.sorted.next).toBe('1')
    expect(found.all.total).toBe(4)
    expect(found.tried.results.map((row) => row.candidateKey)).toEqual(['7'])
    expect(found.grepped.results.map((row) => row.leftKey)).toEqual(['d'])
  })

  it('reads a run back by the strategy slot it resolved and by the time a stage took, and answers the tool contract', async () => {
    const found = await inTemporaryStore((store) =>
      Effect.gen(function* () {
        yield* store.write(wrote(MAPPING))
        const slot = yield* store.runsWhere({...TARGET, where: 'strategyStructure == "flat-assignment"'})
        const other = yield* store.runsWhere({...TARGET, where: 'strategyStructure == "gumtree"'})
        const slow = yield* store.runsWhere({...TARGET, where: 'totalMs > 5 && designMs == 1'})
        const quick = yield* store.runsWhere({...TARGET, where: 'totalMs > 100'})
        return {slot, other, slow, quick}
      }),
    )
    expect(found.slot.results.map((row) => [row.revision, row.strategyNearness, row.pageHash])).toEqual([
      ['1', 'normalized-gaussian-wasserstein', 'page-hash'],
    ])
    expect(found.other.results).toEqual([])
    expect(found.slow.results.map((row) => row.totalMs)).toEqual([6])
    expect(found.quick.total).toBe(0)
    expect(
      QueryOutputSchema.safeParse({results: found.slot.results, total: found.slot.total, next: found.slot.next})
        .success,
    ).toBe(true)
  })

  it('tells two runs of one target apart by what each produced, and keeps the counts a check scored on the run it scored', async () => {
    const apart = await inTemporaryStore((store) =>
      Effect.gen(function* () {
        const first = yield* store.write(wrote(MAPPING))
        yield* store.scored({
          ...TARGET,
          revision: first,
          pairs: 4,
          scored: {
            deltasReported: 5,
            deltasHonoured: 3,
            deltasViolated: 2,
            deltasAdvisory: 1,
            pins: 0,
            unpaired: 2,
          },
        })
        const second = yield* store.write(wrote(ONE_PAIR))
        const all = yield* store.runsWhere({...TARGET, sort: [{field: 'id', dir: 'asc'}]})
        const thin = yield* store.runsWhere({...TARGET, where: 'pairsTentative > 0'})
        const reported = yield* store.runsWhere({...TARGET, where: 'deltasViolated > 1'})
        return {first, second, all, thin, reported}
      }),
    )
    expect(
      apart.all.results.map((row) => [
        row.revision,
        row.pairsMatched,
        row.pairsTentative,
        row.pairsLost,
        row.pairsOrphaned,
        row.deltasReported,
        row.deltasHonoured,
        row.deltasViolated,
        row.deltasAdvisory,
        row.scoredPins,
        row.scoredUnpaired,
      ]),
    ).toEqual([
      [apart.first, 1, 1, 1, 1, 5, 3, 2, 1, 0, 2],
      [apart.second, 1, 0, 0, 0, null, null, null, null, null, null],
    ])
    expect(apart.thin.results.map((row) => row.revision)).toEqual([apart.first])
    expect(apart.reported.results.map((row) => row.revision)).toEqual([apart.first])
  })

  it('leaves the counts of a run alone when the scoring covered only part of the pairs it wrote', async () => {
    const part = await inTemporaryStore((store) =>
      Effect.gen(function* () {
        const revision = yield* store.write(wrote(MAPPING))
        const some: RunScored = {
          deltasReported: 9,
          deltasHonoured: 9,
          deltasViolated: 0,
          deltasAdvisory: 0,
          pins: 0,
          unpaired: 0,
        }
        yield* store.scored({...TARGET, revision, pairs: 2, scored: some})
        const regional = yield* store.runsWhere({...TARGET})
        yield* store.scored({...TARGET, revision, pairs: 4, scored: some})
        const whole = yield* store.runsWhere({...TARGET})
        const unknown = yield* store.runsWhere({...TARGET, where: 'deltasReported > 0'})
        return {regional, whole, unknown}
      }),
    )
    expect(part.regional.results.map((row) => [row.deltasReported, row.deltasHonoured, row.scoredPins])).toEqual([
      [null, null, null],
    ])
    expect(part.whole.results.map((row) => [row.deltasReported, row.deltasHonoured, row.scoredPins])).toEqual([
      [9, 9, 0],
    ])
    expect(part.unknown.total).toBe(1)
  })

  it('answers a predicate over a run column no row carries with no rows instead of a failure', async () => {
    const asked = await inTemporaryStore((store) =>
      Effect.gen(function* () {
        yield* store.write(wrote(MAPPING))
        const unknown = yield* store.runsWhere({...TARGET, where: 'gumtreeDepth > 1'})
        const unscored = yield* store.runsWhere({...TARGET, where: 'deltasReported > 0'})
        const standing = yield* store.runsWhere({...TARGET, where: 'pairsMatched > 0'})
        return {unknown, unscored, standing}
      }),
    )
    expect(asked.unknown).toEqual({results: [], total: 0, next: null})
    expect(asked.unscored).toEqual({results: [], total: 0, next: null})
    expect(asked.standing.total).toBe(1)
  })

  it('counts the ballots of each margin band and the share the assignment chose', async () => {
    const bands = await inTemporaryStore((store) =>
      Effect.gen(function* () {
        yield* store.write(wrote(MAPPING))
        return yield* store.calibration({...TARGET, bands: [0.1, 0.5]})
      }),
    )
    expect(bands).toEqual([
      {from: null, to: 0.1, pairs: 1, matched: 0, ballots: 2, share: 0},
      {from: 0.1, to: 0.5, pairs: 0, matched: 0, ballots: 0, share: 0},
      {from: 0.5, to: null, pairs: 2, matched: 1, ballots: 2, share: 0.5},
    ])
  })

  it('gives a run of its own revision, so a changed property leaves the baseline readable and reports what moved between the two', async () => {
    const changed = await inTemporaryStore((store, db) =>
      Effect.gen(function* () {
        const baseline = yield* store.write(wrote(MAPPING))
        const after = yield* store.write(wrote(moveThin(), MOVED_NODES))
        const newest = yield* store.read(TARGET)
        const first = yield* store.edgesWhere({...TARGET, revision: baseline})
        const sighted = yield* db
          .select()
          .from(observations)
          .where(eq(observations.object, objectId({target: {project: PROJECT, ...TARGET}, model: 'dom', key: '2'})))
          .orderBy(observations.revision)
        const runRows = yield* db.select().from(runs).orderBy(runs.id)
        return {
          baseline,
          after,
          revision: newest?.revision ?? null,
          first: first.results.map((row) => `${row.leftKey}:${row.rightKey ?? 'none'}`),
          sighted: sighted.map((row) => [String(row.revision), row.boxW, row.fingerprint]),
          runs: runRows.map((row) => [String(row.id), row.pageHash]),
          moved: yield* store.moved({...TARGET, from: baseline, to: after}),
        }
      }),
    )
    expect([changed.baseline, changed.after]).toEqual(['1', '2'])
    expect(changed.revision).toBe(changed.after)
    expect(changed.first).toEqual(['a:1', 'b:2', 'c:3', 'd:none'])
    expect(changed.sighted).toEqual([
      [changed.baseline, 10, 'd2'],
      [changed.after, 40, 'd2-padded'],
    ])
    expect(changed.runs).toEqual([
      [changed.baseline, 'page-hash'],
      [changed.after, 'page-hash'],
    ])
    expect(
      changed.moved.map((change) => [
        change.node.key,
        change.was?.rightKey ?? 'none',
        change.now?.rightKey ?? 'none',
        change.was?.state ?? 'gone',
        change.now?.state ?? 'gone',
      ]),
    ).toEqual([
      ['b', '2', 'none', 'tentative', 'gone'],
      ['b', 'none', '4', 'gone', 'matched'],
      ['c', '3', 'none', 'lost', 'gone'],
      ['d', 'none', 'none', 'orphan', 'gone'],
    ])
  })

  it('keeps every run it wrote instead of writing over one, and refuses a row that repeats a revision', async () => {
    const twice = await inTemporaryStore((store, db) =>
      Effect.gen(function* () {
        const baseline = yield* store.write(wrote(MAPPING))
        const once = yield* store.edgesWhere({...TARGET, revision: baseline})
        const banded = yield* store.calibration({...TARGET, bands: [0.1, 0.5]})
        yield* store.write(wrote(MAPPING))
        const again = yield* store.edgesWhere({...TARGET, revision: baseline})
        const rewritten = yield* store.calibration({...TARGET, revision: baseline, bands: [0.1, 0.5]})
        const row = (yield* db
          .select()
          .from(edges)
          .where(eq(edges.revision, Number(baseline)))
          .limit(1))[0]
        const repeated = yield* Effect.exit(
          db.insert(edges).values({...row, seq: undefined} as typeof edges.$inferInsert),
        )
        return {
          once: once.total,
          again: again.total,
          banded,
          rewritten,
          repeated: Exit.isFailure(repeated),
        }
      }),
    )
    expect(twice.again).toBe(twice.once)
    expect(twice.rewritten).toEqual(twice.banded)
    expect(twice.repeated).toBe(true)
  })

  it('writes the run a reading holds for, and takes a reading with no run as the width it was taken at', async () => {
    const kept = await inTemporaryStore((store) =>
      Effect.gen(function* () {
        const degenerate = yield* store.write(wrote(MAPPING))
        const plain = yield* store.observationsWhere({...TARGET, revision: degenerate})
        const run: WidthInterval = {width: 900, from: 768, to: 1023, fromEdge: 'declared', toEdge: 'bisected'}
        const stated = yield* store.write({
          ...wrote(MAPPING),
          observation: observationOfWidth(run.width),
          interval: run,
        })
        const stayed = yield* store.observationsWhere({...TARGET, revision: stated})
        const nameless = yield* Effect.exit(store.write({...wrote(MAPPING), observation: 'wide'}))
        return {plain, stayed, refused: Exit.isFailure(nameless)}
      }),
    )
    expect([
      ...new Set(
        kept.plain.results.map((row) =>
          [row.observation, row.width, row.widthFrom, row.widthTo, row.widthFromEdge, row.widthToEdge].join(':'),
        ),
      ),
    ]).toEqual(['w1280:1280:1280:1280:range:range'])
    expect(kept.plain.total).toBe(NODES.length)
    expect([
      ...new Set(
        kept.stayed.results.map((row) =>
          [row.observation, row.width, row.widthFrom, row.widthTo, row.widthFromEdge, row.widthToEdge].join(':'),
        ),
      ),
    ]).toEqual(['w900:900:768:1023:declared:bisected'])
    expect(kept.refused).toBe(true)
  })

  it('answers a width with the reading whose run contains it, on each bound, on the newest revision that covers it, and with nothing outside every run', async () => {
    const asked = await inTemporaryStore((store) =>
      Effect.gen(function* () {
        const narrow: WidthInterval = {width: 900, from: 768, to: 1023, fromEdge: 'declared', toEdge: 'bisected'}
        const wide: WidthInterval = {width: 1280, from: 1024, to: 1439, fromEdge: 'bisected', toEdge: 'declared'}
        const atRun = (run: WidthInterval) => ({
          ...wrote(MAPPING),
          observation: observationOfWidth(run.width),
          interval: run,
        })
        const first = yield* store.write(atRun(narrow))
        const second = yield* store.write(atRun(wide))
        const inside = yield* store.observationsWhere({...TARGET, width: 800})
        const lowBound = yield* store.observationsWhere({...TARGET, width: narrow.from})
        const highBound = yield* store.observationsWhere({...TARGET, width: narrow.to})
        const nextRun = yield* store.observationsWhere({...TARGET, width: wide.from})
        const lastWidth = yield* store.observationsWhere({...TARGET, width: wide.to})
        const uncovered = yield* store.observationsWhere({...TARGET, width: 1600})
        const again = yield* store.write(atRun(narrow))
        const newest = yield* store.observationsWhere({...TARGET, width: 800})
        return {
          first,
          second,
          again,
          inside,
          lowBound,
          highBound,
          nextRun,
          lastWidth,
          uncovered,
          newest,
        }
      }),
    )
    const revisions = (page: {readonly results: readonly {readonly revision: string}[]}) => [
      ...new Set(page.results.map((row) => row.revision)),
    ]

    expect(revisions(asked.inside)).toEqual([asked.first])
    expect(asked.inside.total).toBe(NODES.length)
    expect(revisions(asked.lowBound)).toEqual([asked.first])
    expect(revisions(asked.highBound)).toEqual([asked.first])
    expect(revisions(asked.nextRun)).toEqual([asked.second])
    expect(revisions(asked.lastWidth)).toEqual([asked.second])
    expect(asked.uncovered).toEqual({results: [], total: 0, next: null})
    expect(revisions(asked.newest)).toEqual([asked.again])
  })

  it('refuses a row the model could not read back, whatever the column it is missing, and a row naming a run it never wrote', async () => {
    const refused = await inTemporaryStore((store, db) =>
      Effect.gen(function* () {
        const unstanding = yield* Effect.exit(
          store.write(wrote(reviveMapping({edges: [WIDE], standings: [], revision: 'r1', fingerprints: null}))),
        )
        yield* store.write(wrote(MAPPING))
        const row = (yield* db.select().from(edges).limit(1))[0]
        const anchored = {
          target: row?.target ?? 0,
          revision: row?.revision ?? 0,
          leftObject: row?.leftObject ?? '',
          rightObject: row?.rightObject ?? '',
        }
        const unpaired = (key: string) => objectId({target: {project: PROJECT, ...TARGET}, model: 'dom', key})
        const halfEdge = yield* Effect.exit(
          db.insert(edges).values({
            ...anchored,
            leftObject: unpaired('1'),
            at: 0,
            kind: 'fom-dom',
            state: 'matched',
            runs: 1,
            missing: 0,
            relation: 'equivalent',
            confidence: 0.5,
            margin: null,
            pinned: false,
            reason: 'vote',
          }),
        )
        const unknownRun = yield* Effect.exit(
          db.insert(edges).values({
            ...anchored,
            leftObject: unpaired('2'),
            revision: RUN_NEVER_WRITTEN,
            at: 0,
            kind: 'fom-dom',
            state: 'matched',
            runs: 1,
            missing: 0,
            relation: 'equivalent',
            confidence: 0.5,
            margin: 0.5,
            pinned: false,
            reason: 'vote',
          }),
        )
        return {
          unstanding: Exit.isFailure(unstanding),
          halfEdge: Exit.isFailure(halfEdge),
          unknownRun: Exit.isFailure(unknownRun),
        }
      }),
    )
    expect(refused).toEqual({unstanding: true, halfEdge: true, unknownRun: true})
  })

  it('opens a second store on the same file beside the first and reads through it while the first writes', async () => {
    const shared = await inSharedStore(({writer, reader, directory}) =>
      Effect.gen(function* () {
        const first = yield* writer.write(wrote(ONE_PAIR))
        const beside = readdirSync(directory).toSorted()
        const [second, alongside] = yield* Effect.all([writer.write(wrote(MAPPING)), reader.read(TARGET)], {
          concurrency: 'unbounded',
        })
        const settled = yield* reader.read(TARGET)
        return {
          first,
          second,
          beside,
          alongside: alongside === null ? null : alongside.revision,
          settled: settled === null ? null : settled.revision,
        }
      }),
    )

    expect(shared.first).toBe('1')
    expect(shared.second).toBe('2')
    expect(shared.beside).toEqual(['mapping.db', 'mapping.db-shm', 'mapping.db-wal'])
    expect(shared.alongside).not.toBeNull()
    expect(shared.settled).toBe(shared.second)
  })
})

describe('a corpus target settled twice', () => {
  const PROJECT = '/repo'

  const PAGE = {route: '/chal1-figma3', tab: 'tab_corpus'}

  const DESIGN = {file: 'figma3-tagged-nodes', node: '0:1'}

  const TARGET = {route: PAGE.route, design: DESIGN}

  const settle = () =>
    settleTarget({
      session: SessionId.make('ses_corpus'),
      design: DESIGN,
      document: null,
      page: PAGE,
      region: null,
      widths: PAGE_WIDTHS,
      boundaries: [],
      deadline: GET_DEADLINE,
    })

  const services = (directory: string) => corpusSettleServices({project: PROJECT, directory})

  const repainted = (styles: Tree<CssomNode>, key: string): Tree<CssomNode> => {
    const node = styles.byKey[key]
    if (node === undefined) return styles
    return {
      ...styles,
      byKey: {...styles.byKey, [key]: {...node, properties: {...node.properties, 'background-color': 'rgb(3, 2, 1)'}}},
    }
  }

  const modelRows = () =>
    Effect.gen(function* () {
      const db = yield* StoreDb
      const rows = yield* db
        .select({model: objects.model, kept: count(objects.key)})
        .from(objects)
        .groupBy(objects.model)
      return Object.fromEntries(rows.map((row) => [row.model, row.kept]))
    })

  it('writes an object for every model the run read', async () => {
    const counted = await Effect.runPromise(
      Effect.gen(function* () {
        yield* settle()
        return yield* modelRows()
      }).pipe(Effect.provide(services(tempDir('design-settle-'))), Effect.scoped, Effect.orDie),
    )

    expect(counted.fom).toBeGreaterThan(0)
    expect(counted.dom).toBeGreaterThan(0)
    expect(counted.cssom).toBeGreaterThan(0)
  })

  it('writes no object for a layer the run never read', async () => {
    const counted = await Effect.runPromise(
      Effect.gen(function* () {
        yield* settle()
        return yield* modelRows()
      }).pipe(Effect.provide(services(tempDir('design-settle-'))), Effect.scoped, Effect.orDie),
    )

    expect(counted.com).toBeUndefined()
    expect(counted.src).toBeUndefined()
  })

  it('reads the bag of the run before it out of the observations it wrote, settles again without pairing, and still drops the print of a repainted element', async () => {
    const read = await Effect.runPromise(
      Effect.gen(function* () {
        const store = yield* MappingStore
        yield* settle()
        const second = yield* settle()
        const kept = mappingOfKind(yield* store.read(TARGET), SOLVED_KIND)
        const {design, page, cssom} = second
        if (kept === null || design === null || page === null || cssom === null) return null
        const sides = {mapping: kept, left: design, right: page, styles: cssom}
        const painted = readAppearance(cssom)
        const key = kept.edges.map((edge) => edge.right.key).find((at) => painted[at] !== undefined) ?? ''
        return {
          paired: second.paired,
          revision: second.value.revision,
          bag: kept.fingerprints,
          blob: readPairedFingerprints(sides),
          moved: contentMoved(sides),
          repainted: contentMoved({...sides, styles: repainted(cssom, key)}),
        }
      }).pipe(Effect.provide(services(tempDir('design-settle-'))), Effect.scoped, Effect.orDie),
    )

    expect(read?.paired).toBe(false)
    expect(read?.revision).toBe('1')
    expect(read?.bag).toEqual(read?.blob)
    expect(Object.keys(read?.bag ?? {})).not.toHaveLength(0)
    expect(read?.moved).toBe(false)
    expect(read?.repainted).toBe(true)
  })

  it('hands back the revision the store minted and never writes over the revision it handed back before', async () => {
    const settled = await Effect.runPromise(
      Effect.gen(function* () {
        const store = yield* MappingStore
        const first = yield* settle()
        const minted = (yield* store.read(TARGET))?.revision ?? null
        const baseline = yield* store.edgesWhere({...TARGET, revision: first.value.revision})
        const second = yield* settle()
        const newest = (yield* store.read(TARGET))?.revision ?? null
        const kept = yield* store.edgesWhere({...TARGET, revision: first.value.revision})
        const everything = yield* store.edgesWhere({...TARGET})
        return {
          first: first.value.revision,
          second: second.value.revision,
          minted,
          newest,
          paired: first.paired,
          baseline: baseline.total,
          kept: kept.total,
          everything: everything.total,
        }
      }).pipe(Effect.provide(services(tempDir('design-settle-'))), Effect.scoped, Effect.orDie),
    )

    expect(settled.paired).toBe(true)
    expect(settled.first).toBe('1')
    expect(settled.first).toBe(settled.minted)
    expect(settled.second).toBe(settled.newest)
    expect(settled.baseline).toBeGreaterThan(0)
    expect(settled.kept).toBe(settled.baseline)
    expect(settled.everything).toBeGreaterThanOrEqual(settled.baseline)
  })
})
