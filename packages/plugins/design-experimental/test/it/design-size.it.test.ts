import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {SIZE_AXES} from '../../src/check/delta-machine.js'
import {FIXED_AXES, fixesTheAxis} from '../../src/hints/hint-reader.js'
import type {Hint} from '../../src/hints/hint.js'
import type {SizeAxis} from '../../src/hints/size.js'
import type {FomNode} from '../../src/model/nodes.js'
import type {Departure} from '../../src/tools/schemas.js'
import {baselineDesign, testRun, type RunRecord} from '../utils/design-run.js'
import {LIVE_PAIRS, readLiveDesign} from '../utils/live/live-pair.js'

describe('a size is read where the design fixes an axis and nowhere else, over every node of the one recorded pair that states its own sizing', () => {
  const PROJECT = '/repo'

  const [PAIR] = LIVE_PAIRS

  const NOTHING_SIZED = 0

  const readSizedAxes = (hint: Hint): readonly SizeAxis[] => {
    if (hint.kind === 'size') return hint.fixed.map((one) => one.axis)
    if (hint.kind !== 'escape' || !SIZE_AXES.includes(hint.property)) return []
    return FIXED_AXES.flatMap((one) => (one.axis === hint.property ? [one.axis] : []))
  }

  const sizedDepartures = (record: RunRecord): readonly Departure[] =>
    record.departures.filter((departure) => readSizedAxes(departure.hint).length > NOTHING_SIZED)

  const readParents = (byKey: Readonly<Record<string, FomNode>>): ReadonlyMap<string, FomNode> =>
    new Map(
      Object.values(byKey).flatMap((node) =>
        node.children.flatMap((child) =>
          Object.entries(byKey).flatMap(([key, held]) => (held === child ? [[key, node] as const] : [])),
        ),
      ),
    )

  const statesNoFixedAxis = (input: {
    readonly departure: Departure
    readonly byKey: Readonly<Record<string, FomNode>>
    readonly parents: ReadonlyMap<string, FomNode>
  }): boolean => {
    const node = input.byKey[input.departure.design.key]
    if (node === undefined) return true
    const parent = input.parents.get(input.departure.design.key) ?? null
    return readSizedAxes(input.departure.hint).some((axis) =>
      FIXED_AXES.every((one) => one.axis !== axis || !fixesTheAxis({node, parent, axis: one})),
    )
  }

  it('reports a size only where the design fixes that axis on a node that carries one, so a group, a vector, a box as big as its contents and a box as big as its parent are reported nowhere, however far the page lays them from the design', async () => {
    expect(PAIR, 'this suite holds no recorded pair of a design that states its own sizing').toBeDefined()
    if (PAIR === undefined) return

    const baseline = await baselineDesign({
      project: PROJECT,
      directory: tempDir('design-size-'),
      run: testRun({route: PAIR.route, design: PAIR.design, channels: []}),
    })
    expect(baseline.paired).toBe(true)

    const design = await Effect.runPromise(readLiveDesign(PAIR))
    const parents = readParents(design.byKey)
    const sized = sizedDepartures(baseline)
    expect(
      sized.length,
      'this pair states no fixed size anywhere the page lays out, so the sweep proves nothing',
    ).toBeGreaterThan(NOTHING_SIZED)
    expect(
      sized
        .filter((departure) => statesNoFixedAxis({departure, byKey: design.byKey, parents}))
        .map((departure) => `${departure.design.key} ${departure.hint.kind}`),
      'a size is read only where the design fixes that axis on a frame, an instance or a component whose own parent holds it',
    ).toEqual([])
  })
})
