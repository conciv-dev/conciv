import {existsSync} from 'node:fs'
import {join} from 'node:path'
import * as Agent from '@conciv/protocol/schema/agent'
import {SessionId} from '@conciv/protocol/schema/session-id'
import * as Tool from '@conciv/protocol/schema/tool'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Context, Effect, Layer, Result} from 'effect'
import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {edgeStanding, reviveMapping, type Mapping, type StandingEntry} from '../../src/model/mapping.js'
import type {Edge} from '../../src/model/edge.js'
import {AssetFactsSchema, type AssetRole} from '../../src/model/row.js'
import type {RunFacts} from '../../src/model/run.js'
import type {SeenNode} from '../../src/store/seen.js'
import {MEASURED_BAND, MEASURED_TOLERANCES} from '../../src/pairing/tolerances.js'
import {CHANNELS, writePng} from '../../src/raster/raster.js'
import {celLayer} from '../../src/store/cel.js'
import {imageStoreLayer} from '../../src/store/images.js'
import {mappingStoreLayer, StoreDb, storeDbLayer} from '../../src/store/mapping-store.js'
import {assets, images} from '../../src/store/store-schema.js'
import {ImageStore} from '../../src/services/images.js'
import {MappingStore} from '../../src/services/mapping-store.js'
import {designQueryTool, QueryInputSchema, QueryOutputSchema} from '../../src/tools/design-query.js'
import type {AssetOpens} from '../../src/tools/schemas.js'
import {makeTargets} from '../../src/tools/targets.js'
import {checkScorerLayer} from '../../src/check/check-scorer.js'
import {corpusSettleServices} from '../utils/corpus-settle.js'
import type {OpenTabs} from '../../src/tools/page.js'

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

  const NO_TABS: OpenTabs = {
    byId: (tabId) =>
      Effect.succeed({id: tabId, url: 'https://assets.test/', title: 'assets', focused: true, visible: true}),
  }

  const queryCaller = (): Tool.Context => ({
    sessionId: SessionId.make('ses_assets'),
    agent: Agent.Id.make('agent_assets'),
    messageId: undefined,
    id: Tool.CallId.make('call_assets'),
    origin: 'hub',
    client: null,
    clientSession: null,
    browserTabId: null,
    progress: () => Effect.void,
    permission: {assert: () => Effect.void},
  })

  const SIDE = 2

  const ONE_SHADE = 120

  const picture = (shade: number): Uint8Array =>
    writePng({width: SIDE, height: SIDE, data: new Uint8Array(SIDE * SIDE * CHANNELS).fill(shade)})

  const inTemporaryStore = <Value>(
    use: (
      store: MappingStore,
      db: Effect.Success<typeof StoreDb>,
      pictures: ImageStore,
    ) => Effect.Effect<Value, unknown>,
  ) => {
    const directory = tempDir('design-assets-')
    const layer = Layer.merge(mappingStoreLayer(PROJECT), imageStoreLayer(join(directory, 'store'))).pipe(
      Layer.provideMerge(Layer.merge(storeDbLayer(join(directory, 'store')), celLayer)),
      Layer.provide(NodeFileSystem.layer),
    )
    return Effect.runPromise(
      Effect.all([MappingStore, StoreDb, ImageStore]).pipe(
        Effect.flatMap(([store, db, pictures]) => use(store, db, pictures)),
        Effect.provide(layer),
        Effect.scoped,
      ) as Effect.Effect<Value>,
    )
  }

  const queryingStore = (directory: string) =>
    Effect.gen(function* build() {
      const services = yield* Layer.build(
        Layer.provideMerge(
          Layer.merge(checkScorerLayer, imageStoreLayer(join(directory, 'store'))),
          corpusSettleServices({project: PROJECT, directory}),
        ).pipe(Layer.provide(NodeFileSystem.layer)),
      )
      const store = Context.get(services, MappingStore)
      const targets = yield* makeTargets(store)
      yield* targets.remember({route: TARGET.route, designs: [TARGET.design]})
      return {
        query: designQueryTool({services, tabs: NO_TABS, targets}),
        pictures: Context.get(services, ImageStore),
        caller: queryCaller(),
        store,
        db: Context.get(services, StoreDb),
      }
    })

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
      found.all.results.every((row) => AssetFactsSchema.safeParse(row).success),
      'the rows the store answers are well-formed asset rows; where their bytes live is not the store\u2019s fact to state, because the mapping store and the picture store are two directories',
    ).toBe(true)
  })

  it('opens each row at a path through the tool, says a reclaimed row was reclaimed instead of naming a file, and says so once where the store names no folder at all', async () => {
    const directory = tempDir('design-assets-opens-')
    const asked = await Effect.runPromise(
      Effect.gen(function* () {
        const {caller, pictures, query, store, db} = yield* queryingStore(directory)
        const revision = yield* store.write({
          ...TARGET,
          mapping: MAPPING,
          observation: 'w1280',
          nodes: [node('fom', 'a'), node('dom', '1')],
          run: RUN,
          said: null,
        })
        const run = Number.parseInt(revision, 10)
        const bytes = picture(ONE_SHADE)
        const kept = yield* pictures.keep({
          bytes,
          width: SIDE,
          height: SIDE,
          name: {of: 'run', role: 'page', run: revision, region: REGION, picturedNode: null},
        })
        yield* db
          .insert(images)
          .values([{digest: 'taken-digest', bytes: 22, width: 4, height: 4, reclaimed: 99, at: 10}])
        yield* db
          .insert(assets)
          .values([{digest: 'taken-digest', role: 'design', run, region: REGION, at: 10, reclaimed: 99}])
        const answered = yield* query.execute(
          QueryInputSchema.parse({from: 'assets', route: TARGET.route, sort: [{field: 'role', dir: 'asc'}]}),
          caller,
        )
        return {answered: QueryOutputSchema.parse(answered.output), kept}
      }).pipe(Effect.scoped, Effect.orDie),
    )

    const rows = asked.answered.results as readonly {readonly digest: string; readonly opens: AssetOpens}[]

    expect(
      rows.map((row) => row.digest).toSorted(),
      'both rows come back, because a row whose bytes the sweep took is still a row the run kept',
    ).toEqual([asked.kept.digest, 'taken-digest'].toSorted())

    const opened = rows.find((row) => row.digest === asked.kept.digest)?.opens
    expect(
      opened,
      'a row whose bytes are still there opens at the file the digest names under the folder this store keeps its pictures in, so a reader opens it without assembling a path',
    ).toEqual({opens: 'file', path: join(directory, 'store', 'images', `${asked.kept.digest}.png`)})
    expect(
      opened?.opens === 'file' ? existsSync(opened.path) : false,
      'and the path it names is a file that is really there, which is the whole point of the field',
    ).toBe(true)

    const taken = rows.find((row) => row.digest === 'taken-digest')?.opens
    expect(
      taken,
      'a row the sweep took says it was reclaimed and names no file, because a row nobody can open must not be shaped like one that can',
    ).toMatchObject({opens: 'reclaimed', at: 99})
    expect(taken, 'and it carries no path at all, not an empty one').not.toHaveProperty('path')
  })

  it('keeps every role of every region a run compared, under the run and region that name it, and replaces what it kept when the same name is kept again', async () => {
    const ANOTHER_REGION = 'b'

    const kept = await inTemporaryStore((store, _db, pictures) =>
      Effect.gen(function* () {
        const revision = yield* store.write({
          ...TARGET,
          mapping: MAPPING,
          observation: 'w1280',
          nodes: [node('fom', 'a'), node('dom', '1')],
          run: RUN,
          said: null,
        })
        const keep = (role: AssetRole, region: string, shade: number) =>
          pictures.keep({
            bytes: picture(shade),
            width: SIDE,
            height: SIDE,
            name: {of: 'run', role, run: revision, region, picturedNode: null},
          })
        const first = yield* keep('page', REGION, 1)
        yield* keep('design', REGION, 2)
        yield* keep('difference', REGION, 3)
        yield* keep('page', ANOTHER_REGION, 4)
        const again = yield* keep('page', REGION, 5)
        const rows = yield* store.assetsWhere({
          ...TARGET,
          sort: [
            {field: 'region', dir: 'asc'},
            {field: 'role', dir: 'asc'},
          ],
        })
        return {rows, revision, first, again}
      }),
    )

    expect(
      kept.rows.results.map((row) => [row.region, row.role]),
      'a run names a picture by the region it compared and the side the picture shows, so three roles of one region and another region stand side by side',
    ).toEqual([
      [REGION, 'design'],
      [REGION, 'difference'],
      [REGION, 'page'],
      [ANOTHER_REGION, 'page'],
    ])
    expect(
      kept.rows.results.map((row) => row.revision),
      'every picture belongs to the run that compared it',
    ).toEqual([kept.revision, kept.revision, kept.revision, kept.revision])
    expect(kept.again.digest, 'a second picture under one name is another picture').not.toBe(kept.first.digest)
    expect(
      kept.rows.results.find((row) => row.region === REGION && row.role === 'page')?.digest,
      'keeping the same name again replaces the digest it held rather than adding a second row',
    ).toBe(kept.again.digest)
  })

  it('keeps the crops of every node of one region beside the pictures of the region itself, rather than letting one node overwrite another', async () => {
    const FIRST_NODE = '0:49'

    const SECOND_NODE = '0:50'

    const kept = await inTemporaryStore((store, _db, pictures) =>
      Effect.gen(function* () {
        const revision = yield* store.write({
          ...TARGET,
          mapping: MAPPING,
          observation: 'w1280',
          nodes: [node('fom', 'a'), node('dom', '1')],
          run: RUN,
          said: null,
        })
        const keep = (role: AssetRole, picturedNode: string | null, shade: number) =>
          pictures.keep({
            bytes: picture(shade),
            width: SIDE,
            height: SIDE,
            name: {of: 'run', role, run: revision, region: REGION, picturedNode},
          })
        const region = yield* keep('page', null, 1)
        const first = yield* keep('page', FIRST_NODE, 2)
        yield* keep('design', FIRST_NODE, 3)
        yield* keep('difference', FIRST_NODE, 4)
        const second = yield* keep('page', SECOND_NODE, 5)
        yield* keep('design', SECOND_NODE, 6)
        yield* keep('difference', SECOND_NODE, 7)
        const rows = yield* store.assetsWhere({
          ...TARGET,
          sort: [
            {field: 'picturedNode', dir: 'asc'},
            {field: 'role', dir: 'asc'},
          ],
        })
        return {rows, region, first, second}
      }),
    )

    expect(
      kept.rows.results.map((row) => [row.picturedNode, row.role]),
      'a crop is named by the node it pictures, so the three crops of one node stand beside the three of the next and beside the pictures of the whole region, which name no node',
    ).toEqual([
      [null, 'page'],
      [FIRST_NODE, 'design'],
      [FIRST_NODE, 'difference'],
      [FIRST_NODE, 'page'],
      [SECOND_NODE, 'design'],
      [SECOND_NODE, 'difference'],
      [SECOND_NODE, 'page'],
    ])
    expect(
      kept.rows.results
        .filter((row) => row.role === 'page')
        .map((row) => [row.picturedNode, row.digest, row.reclaimed]),
      'every crop still names the bytes it was kept as, so a finding at one node can be looked at after a finding at another was kept',
    ).toEqual([
      [null, kept.region.digest, null],
      [FIRST_NODE, kept.first.digest, null],
      [SECOND_NODE, kept.second.digest, null],
    ])
  })

  it('refuses a second picture of the whole region under one run, region and role, the guarantee naming the node alone would have lost', async () => {
    const refused = await inTemporaryStore((store, db) =>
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
        yield* db.insert(images).values({digest: 'one', bytes: 11, width: 4, height: 4, reclaimed: null, at: 10})
        const row = {digest: 'one', role: 'page', run, region: REGION, at: 10, reclaimed: null} as const
        yield* db.insert(assets).values(row)
        return yield* Effect.result(db.insert(assets).values(row))
      }),
    )

    expect(
      Result.isFailure(refused),
      'two pictures of the whole of one region under one run and role are the same picture twice, and the store says so rather than keeping both',
    ).toBe(true)
  })

  it('refuses a crop that belongs to no run, so a picture of a node is always a picture taken by some run', async () => {
    const refused = await inTemporaryStore((_store, db) =>
      Effect.gen(function* () {
        yield* db.insert(images).values({digest: 'one', bytes: 11, width: 4, height: 4, reclaimed: null, at: 10})
        const withRegion = yield* Effect.result(
          db
            .insert(assets)
            .values({digest: 'one', role: 'page', run: null, region: REGION, picturedNode: '0:49', at: 10}),
        )
        const withoutRegion = yield* Effect.result(
          db
            .insert(assets)
            .values({digest: 'one', role: 'page', run: null, region: null, picturedNode: '0:49', at: 10}),
        )
        return {withRegion, withoutRegion}
      }),
    )

    expect(
      [Result.isFailure(refused.withRegion), Result.isFailure(refused.withoutRegion)],
      'a crop names the region it was cut from and the run that cut it, so one naming a region without a run and one naming neither are both refused',
    ).toEqual([true, true])
  })
})
