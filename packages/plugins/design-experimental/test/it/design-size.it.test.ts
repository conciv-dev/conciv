import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {SIZE_AXES} from '../../src/check/delta-machine.js'
import {FIXED_AXES, fixesTheAxis} from '../../src/hints/hint-reader.js'
import type {Hint} from '../../src/hints/hint.js'
import type {SizeAxis} from '../../src/hints/size.js'
import type {FomNode} from '../../src/model/nodes.js'
import type {Departure} from '../../src/tools/schemas.js'
import {
  baselineDesign,
  movedBetween,
  narrowed,
  printRecord,
  sweepDesign,
  testRun,
  type Channel,
  type Finding,
  type RunRecord,
} from '../utils/design-run.js'
import {LIVE_PAIRS, readLiveDesign} from '../utils/live/live-pair.js'

describe('a fixed size the design states is reported where the page lays that box out at another size, and nowhere a box is as big as its contents or as big as its parent', () => {
  const PROJECT = '/repo'

  const DEPARTS: Finding['verdict'] = 'violated'

  const FIXED_SIZE: Channel = 'fixed size'

  const [PAIR] = LIVE_PAIRS

  const NOTHING_SIZED = 0

  const LAID_OUT = 'px laid out'

  const readSizedAxes = (hint: Hint): readonly SizeAxis[] => {
    if (hint.kind === 'size') return hint.fixed.map((one) => one.axis)
    if (hint.kind !== 'escape' || !SIZE_AXES.includes(hint.property)) return []
    return FIXED_AXES.flatMap((one) => (one.axis === hint.property ? [one.axis] : []))
  }

  const sizedDepartures = (record: RunRecord): readonly Departure[] =>
    record.departures.filter((departure) => readSizedAxes(departure.hint).length > NOTHING_SIZED)

  const statesNoFixedAxis = (input: {
    readonly departure: Departure
    readonly byKey: Readonly<Record<string, FomNode>>
  }): boolean => {
    const node = input.byKey[input.departure.design.key]
    if (node === undefined) return true
    return readSizedAxes(input.departure.hint).some((axis) =>
      FIXED_AXES.every((one) => one.axis !== axis || !fixesTheAxis(node, one)),
    )
  }

  const namesPage = (page: string) => (move: {readonly page: string; readonly node: string}) =>
    move.page === page || move.node === page

  it('narrows the page box of a design node that fixes its size, and the finding at that node moves with it while nothing moves outside the subtree it narrowed', async () => {
    expect(PAIR, 'this suite holds no recorded pair of a design that states its own sizing').toBeDefined()
    if (PAIR === undefined) return

    const run = testRun({route: PAIR.route, design: PAIR.design, channels: [FIXED_SIZE]})
    const baseline = await baselineDesign({project: PROJECT, directory: tempDir('design-size-baseline-'), run})
    printRecord('fixed size baseline', baseline)
    expect(baseline.paired).toBe(true)

    const page = baseline.targets.find((one) => one.channel === FIXED_SIZE)?.page ?? ''
    expect(page, 'no design node of this pair fixes a size at a node the page also lays out').not.toBe('')

    const design = await Effect.runPromise(readLiveDesign(PAIR))
    const unfixed = sizedDepartures(baseline)
      .filter((departure) => statesNoFixedAxis({departure, byKey: design.byKey}))
      .map((departure) => `${departure.design.key} ${departure.hint.kind}`)
    expect(
      unfixed,
      'a size is read only where the design fixes that axis, so a box as big as its contents and one as big as its parent are reported nowhere, however far the page lays them from the design',
    ).toEqual([])
    expect(
      sizedDepartures(baseline).length,
      'this pair states no fixed size anywhere, so the case proves nothing',
    ).toBeGreaterThan(NOTHING_SIZED)

    const [differential] = await sweepDesign({
      project: PROJECT,
      directory: tempDir('design-size-deviated-'),
      run,
      scenarios: [{named: FIXED_SIZE, ground: [], deviation: narrowed(page), departs: DEPARTS, dialect: null}],
      keep: printRecord,
    })
    expect(differential, 'the sweep settled no scenario at all').toBeDefined()
    if (differential === undefined) return
    const {baseline: held, deviated} = differential

    expect(deviated.touched?.page ?? null, 'the scenario narrowed nothing').toBe(page)

    const moved = movedBetween(held, deviated)
      .filter(namesPage(page))
      .filter((move) => (move.after ?? '').includes(LAID_OUT))
    expect(
      moved.map((move) => `${move.kind} ${move.before ?? 'none'} -> ${move.after ?? 'none'}`),
      `narrowing ${page} moved no size finding at all, so the fixed size reader is blind there`,
    ).not.toEqual([])
    expect(
      moved.filter((move) => move.verdict !== DEPARTS).map((move) => `${move.kind} ${move.verdict ?? 'no verdict'}`),
      'the narrowed node reports a size the page lays out and does not call it a departure',
    ).toEqual([])
    expect(
      (deviated.touched?.outside ?? []).map((move) => `${move.page} ${move.kind}`),
      `narrowing ${page} moved a finding outside the subtree rooted there`,
    ).toEqual([])
  })
})
