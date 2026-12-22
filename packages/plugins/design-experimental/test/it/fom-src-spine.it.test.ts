import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import type {Edge} from '../../src/model/edge.js'
import type {Mapping} from '../../src/model/mapping.js'
import {nearestCandidates} from '../../src/pairing/candidates.js'
import {CANDIDATES_KEPT, CARRIED_SPINE, runPairing, SCORED_LABEL} from '../../src/pairing/pair.js'
import {designStrategies} from '../../src/pairing/registry.js'
import {measuredScorer} from '../../src/pairing/scorer.js'
import {assignmentSolver} from '../../src/pairing/solver.js'
import {bandStabiliser} from '../../src/pairing/stabiliser.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'
import type {NamedMatcher} from '../../src/services/matchers.js'
import type {Pairing} from '../../src/services/pair.js'
import {testMatchers} from '../utils/matchers.js'
import {carriedEdges, carriedSpine, groupedByRight, liveDesign, livePage, liveSource} from '../utils/live-pair.js'

describe('the design nodes a recorded live page renders from one component each', () => {
  const NOTHING = 0

  const ONCE = 1

  const DEADLINE = {ms: 240_000}

  const slotted = (name: string): NamedMatcher => {
    const found = designStrategies().named('naming', name)
    if (found === null) throw new Error(`the naming slot registers no strategy named ${name}`)
    return {named: found.name, use: found.use}
  }

  const pairingWith = (naming: NamedMatcher): Pairing => ({
    matchers: testMatchers(naming),
    candidates: nearestCandidates,
    scorer: measuredScorer,
    solver: assignmentSolver,
    covers: [],
    stabiliser: bandStabiliser,
  })

  const settleKind = (input: {
    readonly kind: Parameters<typeof runPairing>[0]['kind']
    readonly left: Parameters<typeof runPairing>[0]['left']
    readonly right: Parameters<typeof runPairing>[0]['right']
    readonly naming: NamedMatcher
    readonly carried: Mapping | null
  }) =>
    Effect.runPromise(
      runPairing({
        kind: input.kind,
        left: input.left,
        right: input.right,
        seeds: [],
        previous: null,
        explained: null,
        carried: input.carried,
        pairing: pairingWith(input.naming),
        deadline: DEADLINE,
        rules: MEASURED_TOLERANCES,
        dialect: NO_DIALECT,
        band: MEASURED_BAND,
        keep: CANDIDATES_KEPT,
        revision: 'live',
      }),
    )

  it('names each of them through the stamps instead of scoring its layer name, bounded by the one hop that was scored, and scores a name only where no page node was paired to carry one', async () => {
    const design = await liveDesign()
    const page = await livePage()
    const source = liveSource(page.stamps)

    expect(Object.keys(design.byKey).length, 'the recorded Figma document holds the whole frame').toBeGreaterThan(100)
    expect(page.stamps.length, 'the recorded page carried a stamp on every element the bundler stamped').toBe(97)

    const solved = await settleKind({
      kind: 'fom-dom',
      left: design,
      right: page.dom,
      naming: slotted(CARRIED_SPINE),
      carried: null,
    })
    const spine = carriedSpine({solved: solved.value.edges, stamps: page.stamps})

    const scored = await settleKind({
      kind: 'fom-src',
      left: design,
      right: source,
      naming: slotted(SCORED_LABEL),
      carried: null,
    })
    const projected = await settleKind({
      kind: 'fom-src',
      left: design,
      right: source,
      naming: slotted(CARRIED_SPINE),
      carried: spine,
    })

    const byName = scored.value.edges.length
    const byStamps = projected.value.edges.length

    expect(
      byStamps,
      `the stamps carry ${String(byStamps)} fom-src edges on this pair where scoring the layer name alone carries ${String(byName)}, over ${String(solved.value.edges.length)} fom-dom pairs the page solve concluded`,
    ).toBeGreaterThan(byName * 10)
    expect(byStamps).toBeGreaterThan(50)

    const carriedOnly = projected.value.edges.filter((edge) => edge.reason.by === 'carried')

    expect(
      carriedOnly.length,
      `the spine carried ${String(carriedOnly.length)} of ${String(byStamps)} edges, and whatever it could not carry was scored by name instead`,
    ).toBeGreaterThan(50)
    expect(
      projected.value.edges.filter((edge) => edge.reason.by !== 'carried').length,
      'an edge the spine could not carry is scored, never minted without a reason',
    ).toBe(byStamps - carriedOnly.length)
    expect(
      new Set(carriedOnly.map((edge) => edge.reason.by === 'carried' && edge.reason.from.model)),
      'the provenance of a carried edge is the dom node its fom-dom hop paired',
    ).toEqual(new Set(['dom']))

    const byComponent = groupedByRight(carriedOnly)
    const busiest = Math.max(NOTHING, ...byComponent.values())

    expect(
      busiest,
      `one component renders ${String(busiest)} design nodes on this page, which a one-to-one assignment cannot say`,
    ).toBeGreaterThan(ONCE)
    expect(
      Math.max(NOTHING, ...groupedByRight(scored.value.edges).values()),
      'the assignment solver claims each component at most once, which is the structural half of the two-of-135',
    ).toBeLessThanOrEqual(ONCE)

    const perDesignNode = new Map<string, number>()
    for (const edge of projected.value.edges)
      perDesignNode.set(edge.left.key, (perDesignNode.get(edge.left.key) ?? NOTHING) + ONCE)

    expect(
      Math.max(NOTHING, ...perDesignNode.values()),
      'the projection is many design nodes onto one component and never one design node onto two',
    ).toBe(ONCE)

    const solvedByLeft = new Map(solved.value.edges.map((edge) => [edge.left.key, edge]))

    expect(
      carriedOnly.filter((edge) => edge.confidence !== solvedByLeft.get(edge.left.key)?.confidence).length,
      'a carried edge claims no more than the weakest hop it passed through, and the stamped hops are certain, so that hop is the page solve',
    ).toBe(NOTHING)
    expect(
      carriedOnly.filter((edge) => edge.confidence >= 1).length,
      'nothing carried through a scored hop claims certainty',
    ).toBe(NOTHING)
    expect(carriedOnly.every((edge) => edge.relation === 'related')).toBe(true)

    const unstamped = Object.keys(design.byKey).filter((key) => !perDesignNode.has(key))

    expect(
      unstamped.length,
      'a design node with no fom-dom partner is the only case with nothing to carry',
    ).toBeGreaterThan(NOTHING)

    const throughComponents = await settleKind({
      kind: 'fom-src',
      left: design,
      right: source,
      naming: slotted(CARRIED_SPINE),
      carried: carriedEdges([
        ...solved.value.edges.map((edge): Edge => ({
          ...edge,
          kind: 'fom-com',
          right: {model: 'com', key: edge.right.key},
        })),
        ...spine.edges.filter((edge) => edge.kind === 'com-src'),
      ]),
    })

    expect(
      throughComponents.value.edges.filter((edge) => edge.reason.by === 'carried').length,
      'a fom-com hop carries nothing onto the source: the correspondence names a component by its export and the stamps name an instance by its node, so the two readings of com share no key',
    ).toBe(NOTHING)

    const stood = carriedOnly.map(
      (edge) => projected.value.at({kind: edge.kind, left: edge.left, right: edge.right})?.state ?? 'absent',
    )

    expect(
      stood.filter((state) => state !== 'matched' && state !== 'tentative'),
      'every edge the spine carried stands in the mapping, graded by the hop it was bounded by and never dropped',
    ).toEqual([])
  })
})
