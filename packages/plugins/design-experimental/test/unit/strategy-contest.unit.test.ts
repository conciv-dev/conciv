import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import type {Score} from '../../src/model/edge.js'
import type {DomNode, FomNode} from '../../src/model/nodes.js'
import type {Ref} from '../../src/model/ref.js'
import type {Tree} from '../../src/model/tree.js'
import {CANDIDATES_KEPT, runPairing} from '../../src/pairing/pair.js'
import {greedySolver} from '../../src/pairing/greedy.js'
import {assignmentSolver} from '../../src/pairing/solver.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'
import type {CostMatrix} from '../../src/services/solver.js'
import {composedPairing} from '../utils/pairing.js'

describe('asking one design and one page through two strategies', () => {
  const APART = 40

  const LEAVES = ['a', 'b', 'c']

  const fom = (key: string, y: number, w: number, children: readonly FomNode[]): FomNode => ({
    key,
    fingerprint: null,
    name: key,
    kind: children.length === 0 ? 'text' : 'frame',
    box: {x: 0, y, w, h: 10},
    text: null,
    fills: [],
    stroke: null,
    effects: [],
    opacity: null,
    autoLayout: null,
    reflow: null,
    sizing: null,
    constraints: null,
    variables: {},
    variants: {},
    clips: null,
    radius: null,
    children,
  })

  const dom = (key: string, y: number, w: number, children: readonly DomNode[]): DomNode => ({
    key,
    fingerprint: null,
    tag: 'div',
    box: {x: 0, y, w, h: 10},
    text: null,
    textBoxes: null,
    rendered: null,
    marks: [],
    role: null,
    label: null,
    children,
  })

  const designTree = (): Tree<FomNode> => {
    const leaves = LEAVES.map((key, at) => fom(key, at * APART, 20, []))
    const root = fom('page', 0, 20, leaves)
    return {root, byKey: Object.fromEntries([['page', root], ...leaves.map((leaf) => [leaf.key, leaf])])}
  }

  const pageTree = (): Tree<DomNode> => {
    const leaves = LEAVES.map((key, at) => dom(`e${key}`, at * APART, 28, []))
    const root = dom('e', 0, 28, leaves)
    return {root, byKey: Object.fromEntries([['e', root], ...leaves.map((leaf) => [leaf.key, leaf])])}
  }

  const askWith = (nearness: string) =>
    Effect.gen(function* ask() {
      const composed = yield* composedPairing({
        nearness: [{before: 'modal-centre-offset'}, {use: nearness}],
      })
      const answer = yield* runPairing({
        kind: 'fom-dom',
        left: designTree(),
        right: pageTree(),
        seeds: [],
        previous: null,
        explained: null,
        carried: null,
        pairing: composed.pairing,
        deadline: {ms: 30_000},
        rules: MEASURED_TOLERANCES,
        dialect: NO_DIALECT,
        band: MEASURED_BAND,
        keep: CANDIDATES_KEPT,
        revision: 'r1',
      })
      return {chosen: composed.chosen, answer}
    })

  it('gets both answers from one config door, names each run by the strategy it ran, and reads a moved score between them', async () => {
    const [kept, challenger] = await Effect.runPromise(
      Effect.all([askWith('normalized-gaussian-wasserstein'), askWith('intersection-over-union')]),
    )

    const paired = (edges: readonly {readonly left: Ref; readonly right: Ref}[]) =>
      edges.map((edge) => `${edge.left.key}->${edge.right.key}`).toSorted()

    expect(
      paired(kept.answer.value.edges),
      'the strategy the runs have always selected pairs the page it was measured on',
    ).toEqual(['a->ea', 'b->eb', 'c->ec', 'page->e'])
    expect(
      paired(challenger.answer.value.edges),
      'and the alternative answers the same design and the same page, so the two are comparable at all',
    ).toEqual(paired(kept.answer.value.edges))

    expect(
      [kept.chosen.nearness, challenger.chosen.nearness],
      'each answer carries the five provenance strings of the composition that produced it, so two runs are told apart by what they ran',
    ).toEqual(['modal-centre-offset>normalized-gaussian-wasserstein', 'modal-centre-offset>intersection-over-union'])
    expect(challenger.chosen.assignment, 'and the slots the config did not name keep what the registry holds').toBe(
      kept.chosen.assignment,
    )

    const readConfidenceAt = (one: {readonly answer: {readonly value: {readonly edges: readonly unknown[]}}}) => {
      const [edge] = (one.answer.value.edges as readonly {readonly left: Ref; readonly confidence: number}[]).filter(
        (found) => found.left.key === 'a',
      )
      return edge?.confidence ?? null
    }

    expect(
      readConfidenceAt(challenger),
      'the alternative is not a label on the same arithmetic: choosing it moves the score the pairing reports',
    ).not.toBe(readConfidenceAt(kept))
  })

  it('runs the baseline the optimal solver is registered to beat, and measures that it beats it', async () => {
    const left: readonly Ref[] = [
      {model: 'fom', key: 'L1'},
      {model: 'fom', key: 'L2'},
    ]
    const right: readonly Ref[] = [
      {model: 'dom', key: 'R1'},
      {model: 'dom', key: 'R2'},
    ]
    const totals: Readonly<Record<string, number>> = {'L1|R1': 10, 'L1|R2': 9, 'L2|R1': 9, 'L2|R2': 1}
    const costs: CostMatrix = {
      left,
      right,
      of: () => right,
      at: (one, other): Score | null => {
        const total = totals[`${one.key}|${other.key}`]
        return total === undefined ? null : {total, terms: {near: total}}
      },
    }
    const REFUSES_NOTHING = 0
    const asked = {costs, refuse: () => REFUSES_NOTHING, deadline: {ms: 30_000}}

    const [optimal, baseline] = await Effect.runPromise(Effect.all([assignmentSolver(asked), greedySolver(asked)]))

    const scored = (edges: readonly {readonly left: Ref; readonly right: Ref}[]) =>
      edges.reduce((sum, edge) => sum + (totals[`${edge.left.key}|${edge.right.key}`] ?? REFUSES_NOTHING), 0)

    expect(
      scored(baseline.value.edges),
      'the baseline takes the highest pair still free and pays for it on the one it has left',
    ).toBe(11)
    expect(
      scored(optimal.value.edges),
      'the optimal solver gives up the single best pair to win the page, which is the comparison the baseline is registered for',
    ).toBe(18)
    expect(scored(optimal.value.edges)).toBeGreaterThan(scored(baseline.value.edges))
  })

  it('selects the baseline through the config door, so the comparison is reachable without editing the registry', async () => {
    const composed = await Effect.runPromise(composedPairing({assignment: [{use: 'greedy-nearest-first'}]}))

    expect(
      composed.chosen.assignment,
      'a run settled by the baseline says so in the string it files, so the store can tell the two apart',
    ).toBe('greedy-nearest-first')
    expect(
      composed.pairing.solver,
      'and the composition hands the pairing the baseline itself, not the default beside it',
    ).toBe(greedySolver)
  })
})
