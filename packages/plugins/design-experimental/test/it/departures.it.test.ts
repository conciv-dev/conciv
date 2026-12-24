import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {PAGE_WIDTHS} from '../../src/pairing/tolerances.js'
import {groupedByCause} from '../../src/tools/departures.js'
import {MappingStore} from '../../src/services/mapping-store.js'
import type {Departure} from '../../src/tools/schemas.js'
import {corpusSettleServices} from '../utils/corpus-settle.js'
import {baselineDesign, CHANNELS} from '../utils/design-run.js'

describe('one entry per departure carries the hint, the verdict, the place and what the pixels saw', () => {
  const PROJECT = '/repo'

  const ROUTE = '/chal1-figma'

  const DESIGN = {file: 'figma-tagged-nodes', node: '408:1198'}

  const NOTHING = 0

  const howRead = (pair: NonNullable<Departure['pairing']['page']>) =>
    pair.read === 'carried' ? `carried through ${pair.through.model}` : `scored by ${pair.by}`

  const scoredOnly = (departures: readonly Departure[]) =>
    departures.flatMap((departure) => (departure.says.answered === 'scored' ? [departure] : []))

  it('joins every signal the check already carries into one entry per departure over a corpus target, and the ballots behind the pair it names are reachable rather than inlined', async () => {
    const directory = tempDir('design-departures-')
    const record = await baselineDesign({
      project: PROJECT,
      directory,
      run: {route: ROUTE, design: DESIGN, by: 'bench', channels: CHANNELS, widths: PAGE_WIDTHS},
    })

    expect(record.departures.length, 'a run that reported findings reports a departure for each').toBeGreaterThan(
      NOTHING,
    )

    const scored = scoredOnly(record.departures)
    expect(
      scored.map(
        (departure) =>
          `${departure.design.key}|${departure.says.answered === 'scored' ? departure.says.page.key : ''}|${departure.hint.kind}|${departure.says.answered === 'scored' ? departure.says.verdict : ''}`,
      ),
      'every finding the run reports has an entry that names the same design node, page node, hint kind and verdict',
    ).toEqual(
      expect.arrayContaining(
        record.findings.map((finding) => `${finding.design}|${finding.node}|${finding.kind}|${finding.verdict}`),
      ),
    )

    const causes = groupedByCause(record.departures)
    expect(
      causes.flatMap((one) => one.seen),
      'grouping a real run by cause loses no place and repeats none: every departure the run reported is reported under exactly one cause',
    ).toEqual(expect.arrayContaining([...record.departures]))
    expect(
      causes.reduce((held, one) => held + one.seen.length, NOTHING),
      'the places under the causes are the departures themselves, so a reader counting causes and a reader walking places read the same run',
    ).toBe(record.departures.length)
    const [departure] = scored
    expect(departure?.hint.kind, 'the entry carries the hint in the hint own words').toBeTypeOf('string')
    expect(departure?.says.answered).toBe('scored')
    expect(
      departure === undefined ? null : departure.place.placed,
      'the entry says where it lives in source, or why it does not',
    ).toBeTypeOf('string')
    expect(
      departure === undefined ? null : departure.pixels.saw,
      'the entry says what the pixel pass saw at that node, or that it never looked',
    ).toBeTypeOf('string')
    expect(
      departure === undefined ? null : departure.pairing.page,
      'the entry says how sure the pair the verdict was read through was, on the entry itself',
    ).not.toBeNull()
    expect(
      scored.every((one) => one.pairing.page !== null),
      'every scored departure on a real target reports the confidence and margin of the pair behind it',
    ).toBe(true)
    expect(
      [...new Set(scored.flatMap((one) => (one.pairing.page === null ? [] : [howRead(one.pairing.page)])))].filter(
        (how) => how === 'scored by name',
      ),
      'a layer name decides a naming pair and never the page pair a verdict was read through, so no entry reports the page pair as scored by name',
    ).toEqual([])
    expect(
      scored.some((one) => one.pairing.page?.read === 'carried'),
      'this target carries a page pair onto a second node, and the entry for it says carried rather than presenting the hop confidence as its own score',
    ).toBe(true)
    expect(departure?.ballots.route).toBe(ROUTE)
    expect(departure?.ballots.where).toBe(`leftKey == ${JSON.stringify(departure?.design.key)}`)

    const reached = await Effect.runPromise(
      Effect.gen(function* behind() {
        const store = yield* MappingStore
        return yield* store.ballotsWhere({
          route: ROUTE,
          design: DESIGN,
          where: departure?.ballots.where,
          revision: departure?.ballots.revision,
        })
      }).pipe(Effect.provide(corpusSettleServices({project: PROJECT, directory})), Effect.scoped, Effect.orDie),
    )

    expect(
      reached.total,
      'the query the entry names answers with the ballots the solve weighed for that design node',
    ).toBeGreaterThan(NOTHING)
    expect(reached.results.map((ballot) => ballot.leftKey)).toEqual(
      reached.results.map(() => departure?.design.key ?? null),
    )

    const asked = departure?.assets
    expect(
      asked?.kept,
      'a departure the check scored names a page node, and a crop is kept under the page node it was cut at, so the entry asks for its own pictures rather than leaving a reader to join digests by hand',
    ).toBe('asked')
    if (departure === undefined || asked === undefined || asked.kept !== 'asked') return
    expect(
      {from: asked.from, route: asked.route, revision: asked.revision},
      'it asks the assets table of this route and this revision, which is the query design_query already answers',
    ).toEqual({from: 'assets', route: ROUTE, revision: departure.ballots.revision})
    expect(
      asked.where,
      'and it asks for the page node the finding was read at and the region it was cut in, because that is what a crop is filed under, and a query over the node alone also answers with the crops another region of this same revision kept',
    ).toBe(
      `picturedNode == ${JSON.stringify(departure.says.answered === 'scored' ? departure.says.page.key : '')} && region == ${JSON.stringify(record.region.key)}`,
    )
    expect(
      asked.took,
      'this run compared no pictures, so it cut no crop at that node, and the entry says the rows its query reaches are an earlier run\u2019s of this pairing rather than shaping them like the crops this call wrote',
    ).toBe('stored')

    const pictured = await Effect.runPromise(
      Effect.gen(function* behind() {
        const store = yield* MappingStore
        return yield* store.assetsWhere({route: ROUTE, design: DESIGN, where: asked.where, revision: asked.revision})
      }).pipe(Effect.provide(corpusSettleServices({project: PROJECT, directory})), Effect.scoped, Effect.orDie),
    )

    expect(
      pictured.results.map((row) => row.picturedNode),
      'the query the entry names answers with the pictures of that one node and of no other, so a reader asking for a finding gets that finding',
    ).toEqual(pictured.results.map(() => (departure.says.answered === 'scored' ? departure.says.page.key : null)))

    const unscored = record.departures.find((one) => one.says.answered === 'absent')
    expect(
      unscored === undefined ? 'none on this target' : unscored.assets.kept,
      'a finding no pair names a page node for asks for nothing and says why, because a query that would match nothing must not be shaped like one that would',
    ).toBe(unscored === undefined ? 'none on this target' : 'none')
  })
})
