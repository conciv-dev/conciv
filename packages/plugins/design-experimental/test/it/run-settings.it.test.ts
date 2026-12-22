import {join} from 'node:path'
import {SqliteClient} from '@effect/sql-sqlite-node'
import {sql} from 'drizzle-orm'
import {makeWithDefaults} from 'drizzle-orm/effect-sqlite-node'
import {migrate} from 'drizzle-orm/sqlite-core/effect/session'
import {Effect, Layer} from 'effect'
import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {reviveMapping} from '../../src/model/mapping.js'
import type {RunFacts} from '../../src/model/run.js'
import {MEASURED_BAND, MEASURED_TOLERANCES} from '../../src/pairing/tolerances.js'
import {MappingStore} from '../../src/services/mapping-store.js'
import {celLayer} from '../../src/store/cel.js'
import {mappingStoreLayer, StoreDb} from '../../src/store/mapping-store.js'
import {migrations} from '../../src/store/migrations.gen.js'
import {runs, settings} from '../../src/store/store-schema.js'

describe('the settings a run points at', () => {
  const PROJECT = '/repo'

  const TARGET = {route: '/pricing', design: {file: 'FILE', node: '1:2'}}

  const OBSERVATION = 'w1280'

  const BEFORE_SETTINGS = migrations.findIndex((one) => one.name === '20261221124025_run_settings')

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

  const EMPTY = reviveMapping({edges: [], standings: [], revision: 'r1', fingerprints: null})

  const inlineRun = (pageHash: string, at: number) => sql`
    insert into runs (
      target_id, observation, route, design_file, design_node, design_hash, page_hash,
      strategy_nearness, strategy_assignment, strategy_text, strategy_structure, channel_order,
      alignment_px, placement_percent_of_separation, length_px, angle_degrees, area_overlap_percent,
      flat_area_delta_e2000, provisional_text_and_edge_delta_e2000, grouping_wins_by_ratio, outranked_by,
      pairing_nearest_ratio, missing_cost, extra_cost, report_when_expected_by_chance_below,
      band_incumbent, band_margin, band_mint, band_retire,
      design_ms, measure_ms, pair_ms, total_ms, trace_id, width_probes, at
    ) values (
      1, ${OBSERVATION}, ${TARGET.route}, ${TARGET.design.file}, ${TARGET.design.node}, ${RUN.designHash}, ${pageHash},
      ${RUN.strategies.nearness}, ${RUN.strategies.assignment}, ${RUN.strategies.text}, ${RUN.strategies.structure},
      ${MEASURED_TOLERANCES.channelOrder.join(',')},
      ${MEASURED_TOLERANCES.alignmentPx}, ${MEASURED_TOLERANCES.placementPercentOfSeparation},
      ${MEASURED_TOLERANCES.lengthPx}, ${MEASURED_TOLERANCES.angleDegrees}, ${MEASURED_TOLERANCES.areaOverlapPercent},
      ${MEASURED_TOLERANCES.color.flatAreaDeltaE2000}, ${MEASURED_TOLERANCES.color.provisionalTextAndEdgeDeltaE2000},
      ${MEASURED_TOLERANCES.spacing.groupingWinsByRatio}, ${MEASURED_TOLERANCES.spacing.outrankedBy},
      ${MEASURED_TOLERANCES.pairingNearestRatio}, ${MEASURED_TOLERANCES.asymmetry.missingCost},
      ${MEASURED_TOLERANCES.asymmetry.extraCost}, ${MEASURED_TOLERANCES.reportWhenExpectedByChanceBelow},
      ${MEASURED_BAND.incumbent}, ${MEASURED_BAND.margin}, ${MEASURED_BAND.mint}, ${MEASURED_BAND.retire},
      1, 2, 3, 6, 'trace', 4, ${at}
    )
  `

  const NO_FLOOR = 0

  const UNSTATED = 'unstated'

  it('carries the settings of a run written inline into one shared row, and a run that states a naming strategy or a confidence floor is a configuration of its own', async () => {
    const carried = await Effect.runPromise(
      Effect.gen(function* () {
        const directory = tempDir('design-run-settings-')
        const client = yield* Layer.build(SqliteClient.layer({filename: join(directory, 'mapping.db')}))
        const db = yield* makeWithDefaults().pipe(Effect.provide(client))
        yield* migrate(migrations.slice(0, BEFORE_SETTINGS), db._.session)
        yield* db.run(
          sql`insert into targets (project, route, design_file, design_node) values (${PROJECT}, ${TARGET.route}, ${TARGET.design.file}, ${TARGET.design.node})`,
        )
        yield* db.run(inlineRun('page-one', 100))
        yield* db.run(inlineRun('page-two', 200))
        yield* migrate(migrations, db._.session)
        const settled = yield* Effect.gen(function* () {
          const store = yield* MappingStore
          const wrote = (run: RunFacts) =>
            store.write({...TARGET, mapping: EMPTY, observation: OBSERVATION, nodes: [], run, said: null})
          const stated = yield* wrote(RUN)
          const unfloored = yield* wrote({...RUN, band: {...MEASURED_BAND, confidence: NO_FLOOR}})
          const baseline = yield* wrote({...RUN, strategies: {...RUN.strategies, naming: 'exact-label'}})
          const read = yield* store.runsWhere({...TARGET, sort: [{field: 'id', dir: 'asc'}]})
          return {stated, unfloored, baseline, read}
        }).pipe(
          Effect.provide(
            mappingStoreLayer(PROJECT).pipe(Layer.provideMerge(Layer.merge(Layer.succeed(StoreDb)(db), celLayer))),
          ),
        )
        const settingsRows = yield* db.select().from(settings)
        const runRows = yield* db.select().from(runs).orderBy(runs.id)
        return {settingsRows, runRows, ...settled}
      }).pipe(Effect.scoped, Effect.orDie),
    )

    const settingsAt = (id: string | undefined) => carried.settingsRows.find((row) => row.id === id) ?? null

    const namedBy = (run: number) => settingsAt(carried.runRows.find((row) => row.id === run)?.settings)

    expect(carried.settingsRows).toHaveLength(4)
    expect(
      [namedBy(1)?.id, namedBy(2)?.id],
      'two runs written before the settings table shared one carried row, and still do',
    ).toEqual(['carried:1', 'carried:1'])
    expect([namedBy(1)?.nearness, namedBy(1)?.alignmentPx]).toEqual([
      RUN.strategies.nearness,
      MEASURED_TOLERANCES.alignmentPx,
    ])
    expect(
      [namedBy(1)?.naming, namedBy(1)?.bandConfidence],
      'a run written before the naming slot existed states none, and refused nothing for want of confidence',
    ).toEqual([UNSTATED, NO_FLOOR])
    expect(
      [namedBy(3)?.naming, namedBy(3)?.bandConfidence],
      'a run that names a naming strategy and a floor is a different configuration from the carried row',
    ).toEqual([RUN.strategies.naming, MEASURED_BAND.confidence])
    expect(
      [namedBy(4)?.naming, namedBy(4)?.bandConfidence],
      'dropping the floor alone is a configuration of its own, so the floor is part of what a settings row says',
    ).toEqual([RUN.strategies.naming, NO_FLOOR])
    expect(
      [namedBy(5)?.naming, namedBy(5)?.bandConfidence],
      'naming the baseline matcher alone is a configuration of its own, so the slot is part of what a settings row says',
    ).toEqual(['exact-label', MEASURED_BAND.confidence])
    expect(
      new Set([namedBy(3)?.id, namedBy(4)?.id, namedBy(5)?.id]).size,
      'three runs that differ in one field each point at three rows',
    ).toBe(3)
    expect(carried.runRows.map((row) => [row.id, row.settings, row.pageHash, row.at])).toEqual([
      [1, 'carried:1', 'page-one', 100],
      [2, 'carried:1', 'page-two', 200],
      [3, namedBy(3)?.id, RUN.pageHash, carried.runRows[2]?.at],
      [4, namedBy(4)?.id, RUN.pageHash, carried.runRows[3]?.at],
      [5, namedBy(5)?.id, RUN.pageHash, carried.runRows[4]?.at],
    ])
    expect([carried.stated, carried.unfloored, carried.baseline]).toEqual(['3', '4', '5'])
    expect(carried.read.results.map((row) => [row.revision, row.alignmentPx, row.bandMargin, row.route])).toEqual([
      ['1', MEASURED_TOLERANCES.alignmentPx, MEASURED_BAND.margin, TARGET.route],
      ['2', MEASURED_TOLERANCES.alignmentPx, MEASURED_BAND.margin, TARGET.route],
      ['3', MEASURED_TOLERANCES.alignmentPx, MEASURED_BAND.margin, TARGET.route],
      ['4', MEASURED_TOLERANCES.alignmentPx, MEASURED_BAND.margin, TARGET.route],
      ['5', MEASURED_TOLERANCES.alignmentPx, MEASURED_BAND.margin, TARGET.route],
    ])
  })
})
