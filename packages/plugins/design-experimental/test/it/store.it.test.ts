import {join} from 'node:path'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Effect, Exit, Layer} from 'effect'
import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import type {Ballot, Edge} from '../../src/model/edge.js'
import {persistMapping, reviveMapping, type Mapping, type StandingEntry} from '../../src/model/mapping.js'
import type {Ref} from '../../src/model/ref.js'
import {celLayer} from '../../src/store/cel.js'
import {mappingStoreLayer, StoreDb, storeDbLayer} from '../../src/store/mapping-store.js'
import {edges} from '../../src/store/store-schema.js'
import {MappingStore} from '../../src/services/mapping-store.js'

describe('the mapping the store keeps', () => {
  const PROJECT = '/repo'

  const TARGET = {route: '/pricing', design: {file: 'FILE', node: '1:2'}}

  const ballot = (key: string, score: number, won: boolean): Ballot => ({
    candidate: {model: 'dom', key},
    score: {total: score, terms: {structure: score}},
    won,
  })

  const pair = (input: {
    readonly left: string
    readonly right: string
    readonly margin: number
    readonly ballots: readonly Ballot[]
  }): Edge => ({
    kind: 'fom-dom',
    left: {model: 'fom', key: input.left},
    right: {model: 'dom', key: input.right},
    cardinality: 'one',
    reason: {by: 'vote', ballots: [...input.ballots]},
    confidence: 0.9,
    margin: input.margin,
    pinned: false,
    moved: null,
  })

  const WIDE = pair({left: 'a', right: '1', margin: 0.8, ballots: [ballot('1', 2, true), ballot('9', 1, false)]})

  const THIN = pair({left: 'b', right: '2', margin: 0.05, ballots: [ballot('2', 1.1, true), ballot('8', 1, false)]})

  const GONE = pair({left: 'c', right: '3', margin: 0.7, ballots: []})

  const ORPHAN: Ref = {model: 'fom', key: 'd'}

  const standings: readonly StandingEntry[] = [
    {node: WIDE.left, standing: {state: 'matched', edge: WIDE, runs: 3}},
    {node: THIN.left, standing: {state: 'tentative', edge: THIN, runs: 1}},
    {node: GONE.left, standing: {state: 'lost', was: GONE, missing: 2}},
    {node: ORPHAN, standing: {state: 'orphan', tried: [ballot('7', 0.2, false)]}},
  ]

  const MAPPING: Mapping = reviveMapping({edges: [WIDE, THIN], standings, revision: 1, fingerprints: null})

  const moveThin = (mapping: Mapping): Mapping => {
    const moved = {...THIN, right: {model: 'dom' as const, key: '4'}, margin: 0.6}
    return reviveMapping({
      edges: [WIDE, moved],
      standings: [
        {node: WIDE.left, standing: {state: 'matched', edge: WIDE, runs: 4}},
        {node: moved.left, standing: {state: 'matched', edge: moved, runs: 1}},
      ],
      revision: mapping.revision + 1,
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

  it('gives back every standing it was written, and nothing before a write', async () => {
    const read = await inTemporaryStore((store) =>
      Effect.gen(function* () {
        const empty = yield* store.read(TARGET)
        yield* store.write({...TARGET, mapping: MAPPING})
        const kept = yield* store.read(TARGET)
        const misplaced = reviveMapping({
          edges: [WIDE],
          standings: [{node: ORPHAN, standing: {state: 'matched', edge: WIDE, runs: 1}}],
          revision: 2,
          fingerprints: null,
        })
        const refused = yield* Effect.exit(store.write({...TARGET, mapping: misplaced}))
        return {empty, kept: kept === null ? null : persistMapping(kept), failed: Exit.isFailure(refused)}
      }),
    )
    expect(read.empty).toBeNull()
    expect(read.kept).toEqual(persistMapping(MAPPING))
    expect(read.failed).toBe(true)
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
        yield* store.write({...TARGET, mapping: MAPPING})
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

  it('counts the ballots of each margin band and the share that won', async () => {
    const bands = await inTemporaryStore((store) =>
      Effect.gen(function* () {
        yield* store.write({...TARGET, mapping: MAPPING})
        return yield* store.calibration({...TARGET, bands: [0.1, 0.5]})
      }),
    )
    expect(bands).toEqual([
      {from: null, to: 0.1, pairs: 1, matched: 0, ballots: 2, share: 0},
      {from: 0.1, to: 0.5, pairs: 0, matched: 0, ballots: 0, share: 0},
      {from: 0.5, to: null, pairs: 2, matched: 1, ballots: 2, share: 0.5},
    ])
  })

  it('leaves the earlier revision readable and reports what moved between the two', async () => {
    const runs = await inTemporaryStore((store) =>
      Effect.gen(function* () {
        yield* store.write({...TARGET, mapping: MAPPING})
        yield* store.write({...TARGET, mapping: moveThin(MAPPING)})
        const newest = yield* store.read(TARGET)
        const first = yield* store.edgesWhere({...TARGET, revision: 1})
        return {
          revision: newest?.revision ?? null,
          first: first.results.map((row) => `${row.leftKey}:${row.rightKey ?? 'none'}`),
          moved: yield* store.moved({...TARGET, from: 1, to: 2}),
        }
      }),
    )
    expect(runs.revision).toBe(2)
    expect(runs.first).toEqual(['a:1', 'b:2', 'c:3', 'd:none'])
    expect(
      runs.moved.map((change) => [change.node.key, change.was?.state ?? 'gone', change.now?.state ?? 'gone']),
    ).toEqual([
      ['b', 'tentative', 'matched'],
      ['c', 'lost', 'gone'],
      ['d', 'orphan', 'gone'],
    ])
  })

  it('writes a revision twice without doubling a row, and refuses a duplicate underneath', async () => {
    const twice = await inTemporaryStore((store, db) =>
      Effect.gen(function* () {
        yield* store.write({...TARGET, mapping: MAPPING})
        const once = yield* store.edgesWhere({...TARGET})
        const banded = yield* store.calibration({...TARGET, bands: [0.1, 0.5]})
        yield* store.write({...TARGET, mapping: MAPPING})
        const again = yield* store.edgesWhere({...TARGET})
        const rewritten = yield* store.calibration({...TARGET, bands: [0.1, 0.5]})
        const row = (yield* db.select().from(edges).limit(1))[0]
        const doubled = yield* Effect.exit(
          db.insert(edges).values({...row, seq: undefined} as typeof edges.$inferInsert),
        )
        return {once: once.total, again: again.total, banded, rewritten, doubled: Exit.isFailure(doubled)}
      }),
    )
    expect(twice.again).toBe(twice.once)
    expect(twice.rewritten).toEqual(twice.banded)
    expect(twice.doubled).toBe(true)
  })

  it('refuses a row the model could not read back, whatever the column it is missing', async () => {
    const refused = await inTemporaryStore((store, db) =>
      Effect.gen(function* () {
        const orphanOnly = reviveMapping({
          edges: [],
          standings: [{node: ORPHAN, standing: {state: 'orphan', tried: []}}],
          fingerprints: null,
          revision: 1,
        })
        const unnamed = yield* Effect.exit(store.write({...TARGET, mapping: orphanOnly}))
        const unstanding = yield* Effect.exit(
          store.write({
            ...TARGET,
            mapping: reviveMapping({edges: [WIDE], standings: [], revision: 1, fingerprints: null}),
          }),
        )
        yield* store.write({...TARGET, mapping: MAPPING})
        const target = (yield* db.select().from(edges).limit(1))[0]?.target ?? 0
        const halfEdge = yield* Effect.exit(
          db.insert(edges).values({
            target,
            revision: 9,
            at: 0,
            kind: 'fom-dom',
            leftKey: 'z',
            rightKey: '9',
            state: 'matched',
            runs: 1,
            missing: 0,
            cardinality: 'one',
            confidence: 0.5,
            margin: null,
            pinned: false,
            reason: 'vote',
          }),
        )
        return {
          unnamed: Exit.isFailure(unnamed),
          unstanding: Exit.isFailure(unstanding),
          halfEdge: Exit.isFailure(halfEdge),
        }
      }),
    )
    expect(refused).toEqual({unnamed: true, unstanding: true, halfEdge: true})
  })
})
