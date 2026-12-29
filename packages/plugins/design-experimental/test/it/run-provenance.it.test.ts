import {execFile} from 'node:child_process'
import {mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {promisify} from 'node:util'
import * as NodeServices from '@effect/platform-node/NodeServices'
import {eq} from 'drizzle-orm'
import {Effect, Layer} from 'effect'
import {describe, expect, it} from 'vitest'
import type {AssetProducer} from '../../src/model/shot.js'
import {reviveMapping} from '../../src/model/mapping.js'
import type {ChosenStrategies, RunFacts} from '../../src/model/run.js'
import {MEASURED_BAND, MEASURED_TOLERANCES} from '../../src/pairing/tolerances.js'
import {writePng} from '../../src/raster/raster.js'
import {ImageStore} from '../../src/services/images.js'
import {ChosenStrategies as RunningStrategies} from '../../src/services/chosen.js'
import {MappingStore} from '../../src/services/mapping-store.js'
import {Cel, celLayer} from '../../src/store/cel.js'
import {readSettledBy} from '../../src/store/checkouts.js'
import {StoreDb, storeDbLayer, type StoreDatabase} from '../../src/store/database.js'
import {runs} from '../../src/store/store-schema.js'
import {imageStoreLayer} from '../../src/store/images.js'
import {mappingStoreLayer} from '../../src/store/mapping-store.js'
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

  const inStore = <A>(
    input: {readonly directory: string; readonly running: ChosenStrategies},
    use: (store: MappingStore) => Effect.Effect<A, unknown, Cel | ImageStore | StoreDatabase>,
  ): Promise<A> =>
    Effect.runPromise(
      Effect.gen(function* run() {
        const store = yield* MappingStore
        return yield* use(store)
      }).pipe(
        Effect.provide(
          Layer.merge(mappingStoreLayer(input.directory), imageStoreLayer(input.directory)).pipe(
            Layer.provideMerge(Layer.merge(storeDbLayer(input.directory), celLayer)),
            Layer.provide(Layer.succeed(RunningStrategies)(input.running)),
            Layer.provide(NodeServices.layer),
          ),
        ),
        Effect.scoped,
      ),
    )

  const temporary = (named: string): string => `${process.env.TMPDIR ?? '/tmp'}/design-${named}-${String(process.pid)}`

  const git = promisify(execFile)

  const madeCheckout = async (directory: string): Promise<void> => {
    await mkdir(directory, {recursive: true})
    await git('git', ['init', '-b', 'main'], {cwd: directory})
    await git(
      'git',
      [
        '-c',
        'user.email=runs@design.test',
        '-c',
        'user.name=the design plugin',
        'commit',
        '--allow-empty',
        '-m',
        'the tree these runs are measured against',
      ],
      {cwd: directory},
    )
  }

  const wrote = (input: {
    readonly store: MappingStore
    readonly strategies: ChosenStrategies
    readonly observation: string
    readonly design?: string
  }) =>
    input.store.write({
      route: ROUTE,
      design: DESIGN,
      mapping: reviveMapping({edges: [], standings: [], revision: 'unwritten', fingerprints: null}),
      culled: [],
      observation: input.observation,
      nodes: [],
      run: {...facts(input.strategies), designHash: input.design ?? 'design-hash'},
      said: null,
    })

  it('writes the five strings the composition chose and answers them back through a runs query that can tell two strategies apart', async () => {
    const directory = temporary('run-provenance')

    const [kept, baseline] = await Effect.runPromise(
      Effect.all([composedPairing(), composedPairing({assignment: [{use: 'greedy-nearest-first'}]})]),
    )

    const answered = await inStore({directory, running: kept.chosen}, (store) =>
      Effect.gen(function* written() {
        yield* wrote({store, strategies: kept.chosen, observation: observationOfWidth(WIDE)})
        yield* wrote({store, strategies: baseline.chosen, observation: observationOfWidth(NARROW)})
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
    const code = await Effect.runPromise(readSettledBy())
    expect(first).toMatchObject({
      codeVersion: code.version,
      codeCommit: code.commit,
      codeDirty: code.dirty,
      codeUnread: code.unread,
    })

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

  it('keeps the producer per crop when two design sources return identical bytes and a later check replaces one crop', async () => {
    const directory = temporary('crop-provenance')
    const {chosen} = await Effect.runPromise(composedPairing())
    const rendered = {kind: 'rendered', designSource: 'the Figma REST API'} satisfies AssetProducer
    const painted = {kind: 'painted', designSource: 'the design document on disk'} satisfies AssetProducer
    const first = '1:9'
    const second = '1:10'
    const query = {route: ROUTE, design: DESIGN}
    await inStore({directory, running: chosen}, (store) =>
      Effect.gen(function* () {
        const run = yield* wrote({store, strategies: chosen, observation: observationOfWidth(WIDE)})
        const images = yield* ImageStore
        const size = {width: 1, height: 1}
        const clear = writePng({...size, data: Uint8Array.of(0, 0, 0, 0)})
        const solid = writePng({...size, data: Uint8Array.of(0, 0, 0, 255)})
        const keep = ({
          picturedNode,
          producer,
          bytes,
        }: {
          picturedNode: string
          producer: AssetProducer
          bytes: Uint8Array
        }) =>
          images.keep({
            ...size,
            bytes,
            name: {of: 'run', run, role: 'design', region: DESIGN.node, picturedNode, producer},
          })
        const original = yield* keep({picturedNode: first, producer: painted, bytes: clear})
        yield* keep({picturedNode: second, producer: rendered, bytes: clear})
        const assets = store.assetsWhere({...query, revision: run})
        expect((yield* assets).results).toMatchObject([
          {picturedNode: first, digest: original.digest, producer: painted},
          {picturedNode: second, digest: original.digest, producer: rendered},
        ])
        yield* keep({picturedNode: first, producer: rendered, bytes: clear})
        expect((yield* assets).results[0]).toMatchObject({digest: original.digest, producer: rendered})
        const replaced = yield* keep({picturedNode: first, producer: painted, bytes: solid})
        expect(replaced.digest).not.toBe(original.digest)
        expect((yield* assets).results).toMatchObject([
          {picturedNode: first, digest: replaced.digest, producer: painted},
          {picturedNode: second, digest: original.digest, producer: rendered},
        ])
      }),
    )
    using db = new DatabaseSync(join(directory, 'mapping.db'))
    db.exec('UPDATE assets SET producer = NULL')
    const legacy = await inStore({directory, running: chosen}, (store) => store.assetsWhere(query))
    expect(legacy.results.map((row) => row.producer)).toEqual(['unknown', 'unknown'])
  })

  it('refuses to serve a pairing one strategy settled as the answer to a call that runs another, and names the slot it moved at', async () => {
    const directory = temporary('run-strategy-reuse')

    const [kept, baseline] = await Effect.runPromise(
      Effect.all([composedPairing(), composedPairing({assignment: [{use: 'greedy-nearest-first'}]})]),
    )

    const revision = await inStore({directory, running: kept.chosen}, (store) =>
      wrote({store, strategies: kept.chosen, observation: observationOfWidth(WIDE)}),
    )

    const asBaseline = await inStore({directory, running: baseline.chosen}, (store) => store.vouches({revision}))
    const asKept = await inStore({directory, running: kept.chosen}, (store) => store.vouches({revision}))

    expect(
      asBaseline.state,
      'the pairing the default composition settled is not an answer to a call the baseline solver makes, so the call that reads it back is told to pair again',
    ).toBe('settled-otherwise')
    expect(
      asBaseline.state === 'settled-otherwise' ? asBaseline.why : [],
      'and the reason names the slot and both strategies, because a re-pair nobody can account for is the silence this was',
    ).toEqual([
      `the pairing at revision ${revision} was settled by the assignment strategy ${kept.chosen.assignment} and this call runs ${baseline.chosen.assignment}`,
    ])

    expect(
      ['current', 'unvouched'],
      'while the composition that settled it is served it back, whether or not the working copy running can vouch for its own code',
    ).toContain(asKept.state)
  })

  it('refuses to drop a run while a reading the store kept still names it, so no answer can read a revision the store holds no run for', async () => {
    const directory = temporary('run-still-named')
    const {chosen} = await Effect.runPromise(composedPairing())

    const dropped = await inStore({directory, running: chosen}, (store) =>
      Effect.gen(function* named() {
        const revision = yield* store.write({
          route: ROUTE,
          design: DESIGN,
          mapping: reviveMapping({edges: [], standings: [], revision: 'unwritten', fingerprints: null}),
          culled: [],
          observation: observationOfWidth(WIDE),
          nodes: [],
          run: facts(chosen),
          said: {measured: [], unserved: [], probes: UNMEASURED},
        })
        const db = yield* StoreDb
        const refused = yield* Effect.result(
          Effect.gen(function* dropping() {
            yield* db.delete(runs).where(eq(runs.id, Number.parseInt(revision, 10)))
          }),
        )
        const recorded = yield* store.recorded({route: ROUTE})
        return {revision, refused, recorded}
      }),
    )

    expect(
      dropped.refused._tag,
      'the connection the plugin opens enforces the references the schema states, so a run a reading names cannot be deleted out from under it',
    ).toBe('Failure')
    expect(
      dropped.recorded?.run,
      'and the reading the run wrote still names that run, which is what a reader joining findings or readings through runs depends on',
    ).toBe(dropped.revision)
  })

  it('compares two runs of one page under two strategies as the contest it is, and refuses the comparison once the design has moved under them', async () => {
    const directory = temporary('run-strategy-contest')
    await madeCheckout(directory)

    const [kept, baseline] = await Effect.runPromise(
      Effect.all([composedPairing(), composedPairing({assignment: [{use: 'greedy-nearest-first'}]})]),
    )

    const answered = await inStore({directory, running: kept.chosen}, (store) =>
      Effect.gen(function* compared() {
        const from = yield* wrote({store, strategies: kept.chosen, observation: observationOfWidth(WIDE)})
        const to = yield* wrote({store, strategies: baseline.chosen, observation: observationOfWidth(WIDE)})
        const moved = yield* wrote({
          store,
          strategies: baseline.chosen,
          observation: observationOfWidth(WIDE),
          design: 'design-hash-after-the-design-moved',
        })
        return {
          runs: {from, to, moved},
          contest: yield* store.moved({route: ROUTE, design: DESIGN, from, to}),
          sinceMoved: yield* store.moved({route: ROUTE, design: DESIGN, from, to: moved}),
        }
      }),
    )

    expect(
      answered.contest.comparability.state,
      'two runs of one page in one checkout that differ in the solver alone are the comparison the strategies exist for',
    ).toBe('contested')
    expect(
      answered.contest.comparability.state === 'contested' ? answered.contest.comparability.differ : [],
      'and the comparison names what differs rather than refusing to look',
    ).toEqual([
      `run ${answered.runs.from} was settled by the assignment strategy ${kept.chosen.assignment} and run ${answered.runs.to} by ${baseline.chosen.assignment}`,
    ])

    expect(
      answered.sinceMoved.comparability.state,
      'a design that moved between the two runs leaves nothing to attribute to either strategy',
    ).toBe('incomparable')
    expect(
      answered.sinceMoved.comparability.state === 'incomparable' ? answered.sinceMoved.comparability.why : [],
      'so the refusal says which subject moved and not that the settings differ',
    ).toEqual([
      `run ${answered.runs.from} was measured against the design at design-hash and run ${answered.runs.moved} against the design at design-hash-after-the-design-moved`,
    ])
  })
})
