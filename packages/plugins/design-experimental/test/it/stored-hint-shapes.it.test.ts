import {join} from 'node:path'
import {rm} from 'node:fs/promises'
import {Effect, Layer} from 'effect'
import {DatabaseSync} from 'node:sqlite'
import {describe, expect, it} from 'vitest'
import {HintSchema} from '../../src/hints/hint.js'
import {composedPairing} from '../utils/pairing.js'
import {Cel, celLayer} from '../../src/store/cel.js'
import {ImageStore} from '../../src/services/images.js'
import {storeDbLayer} from '../../src/store/database.js'
import {imageStoreLayer} from '../../src/store/images.js'
import {observationOfWidth} from '../../src/store/seen.js'
import {MappingStore} from '../../src/services/mapping-store.js'
import * as NodeServices from '@effect/platform-node/NodeServices'
import {mappingStoreLayer} from '../../src/store/mapping-store.js'
import type {ChosenStrategies, RunFacts} from '../../src/model/run.js'
import {type Revision, reviveMapping} from '../../src/model/mapping.js'
import {MEASURED_BAND, MEASURED_TOLERANCES} from '../../src/pairing/tolerances.js'
import {ChosenStrategies as RunningStrategies} from '../../src/services/chosen.js'

describe('a finding written before the vocabulary that reads it', () => {
  const ROUTE = '/pricing'

  const DESIGN = {file: 'pricing', node: '1:8'}

  const REGION = '1:8'

  const WIDE = 1440

  const UNMEASURED = 0

  const target = {model: 'dom', key: '/a/b'} as const

  const design = {model: 'fom', key: '2682:18580'} as const

  const facts = (strategies: ChosenStrategies): RunFacts => ({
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
    use: (store: MappingStore) => Effect.Effect<A, unknown, Cel | ImageStore>,
  ): Promise<A> =>
    Effect.runPromise(
      Effect.gen(function* () {
        return yield* use(yield* MappingStore)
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

  const typeface = {
    states: {family: 'Google Sans', style: null},
    asks: {renders: 'deferred', to: '-apple-system', stack: '-apple-system, system-ui'},
    draws: {drew: 'deferred', to: '-apple-system', absent: []},
  }

  const asItWasFiled: readonly {readonly kind: string; readonly hint: Record<string, unknown>}[] = [
    {
      kind: 'type',
      hint: {
        kind: 'type',
        target,
        design,
        token: null,
        leading: null,
        tracking: null,
        typeface,
        weight: null,
        measure: null,
        lines: null,
        trim: null,
      },
    },
    {
      kind: 'growth',
      hint: {
        kind: 'growth',
        target,
        design,
        axis: 'width',
        states: 'hug',
        builds: 'fill',
        authored: {authored: 'utility', utility: 'w-full'},
        why: 'the design hugs the width the page fills',
      },
    },
    {
      kind: 'reach',
      hint: {
        kind: 'reach',
        target,
        design,
        axis: 'height',
        pads: {names: 'stated', amount: {token: '--spacing', as: 'var(--spacing)'}},
        why: 'the design fixes a height its padding reaches',
      },
    },
    {
      kind: 'escape',
      hint: {
        kind: 'escape',
        target,
        design,
        property: 'background-color',
        states: {authored: 'nothing-nameable'},
        built: {authored: 'nothing-nameable'},
        read: null,
        departure: null,
        why: 'the design states #111111 and the page renders white',
      },
    },
    {kind: 'size', hint: {kind: 'size', target, design, fixed: [{axis: 'height', size: {utility: 'h-12'}}]}},
  ]

  const fileOldRows = (input: {readonly directory: string; readonly revision: Revision}): readonly string[] => {
    const db = new DatabaseSync(join(input.directory, 'mapping.db'))
    const insert = db.prepare(
      `insert into findings (target_id, revision, at, region, statement, cause, kind, states, hint, stated_key,
         design_key, page_key, width_from, width_to, width_from_edge, width_to_edge, widths, answered, verdict,
         stands, observed, pairing, saw, placed, pictured)
       values (1, ?, 1, ?, ?, ?, ?, '{}', ?, ?, ?, ?, ?, ?, 'inclusive', 'inclusive', '[1440]', 'scored',
         'violated', 'measured', 'the page', '{"page":null}', 'differences', 'untargeted', 'unread')`,
    )
    const filed = asItWasFiled.map((row, at) => {
      const statement = `filed-as-${row.kind}`
      insert.run(
        Number(input.revision),
        REGION,
        statement,
        `cause-${row.kind}`,
        row.kind,
        JSON.stringify(row.hint),
        design.key,
        design.key,
        target.key,
        WIDE + at,
        WIDE + at,
      )
      return statement
    })
    db.close()
    return filed
  }

  it('is carried forward to the shape today reads, and a kind the vocabulary dropped is removed', async () => {
    const directory = `${process.env.TMPDIR ?? '/tmp'}/design-stored-hints-${String(process.pid)}`
    await rm(directory, {force: true, recursive: true})
    const {chosen} = await Effect.runPromise(composedPairing())

    const revision = await inStore({directory, running: chosen}, (store) =>
      store.write({
        route: ROUTE,
        design: DESIGN,
        mapping: reviveMapping({edges: [], standings: [], revision: 'unwritten', fingerprints: null}),
        culled: [],
        observation: observationOfWidth(WIDE),
        nodes: [],
        run: facts(chosen),
        said: null,
      }),
    )
    const filed = fileOldRows({directory, revision})

    const read = await inStore({directory, running: chosen}, (store) =>
      store.findingsWhere({route: ROUTE, design: DESIGN, revision: String(revision)}),
    )

    expect(
      read.results.map((row) => row.kind),
      'the kind the vocabulary no longer has is dropped, the escape whose sentence became a refusal it cannot carry is dropped with it, and the three it grew a field for are kept',
    ).toEqual(['type', 'growth', 'reach'])
    expect(
      read.results.map((row) => HintSchema.safeParse(row.hint).success),
      'and every hint the store answers parses against the vocabulary that reads it',
    ).toEqual([true, true, true])
    expect(read.results.map((row) => row.hint)).toMatchObject([
      {kind: 'type', slant: null},
      {kind: 'growth', discriminates: true},
      {kind: 'reach', discriminates: true},
    ])
    expect(
      read.results.flatMap((row) => Object.keys(row.hint).filter((field) => field === 'why')),
      'and the sentence the vocabulary dropped is gone from every hint the store answers, rather than riding along unread',
    ).toEqual([])
    expect(
      read.results.every((row) => !filed.includes(row.statement)),
      'and each carries a statement minted from the hint it now holds rather than the one it was filed under',
    ).toBe(true)
  })
})
