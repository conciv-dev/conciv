import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import type {Ref} from '../../src/model/ref.js'
import type {Tree} from '../../src/model/tree.js'
import {everyNodeApart} from '../utils/paired.js'
import type {Score} from '../../src/model/edge.js'
import {corpusBench} from '../utils/bench/bench.js'
import {composedPairing} from '../utils/pairing.js'
import type {CssomNode} from '../../src/model/nodes.js'
import {greedySolver} from '../../src/pairing/greedy.js'
import type {TextRun} from '../../src/model/typography.js'
import {assignmentSolver} from '../../src/pairing/solver.js'
import type {CostMatrix} from '../../src/services/solver.js'
import type {DomNode, FomNode} from '../../src/model/nodes.js'
import type {Corpus, LabelledPage} from '../utils/bench/service.js'
import {CANDIDATES_KEPT, runPairing} from '../../src/pairing/pair.js'
import type {ConfiguredPairing} from '../../src/pairing/composition.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'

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
    ink: null,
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

  it('gets both answers from one config field, names each run by the strategy it ran, and reads a moved score between them', async () => {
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
      differs: everyNodeApart,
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

    const contested = {...asked, costs: {...costs, right: right.slice(0, 1)}}
    const nothingBuilt = {...asked, costs: {...costs, right: [], of: () => []}}
    for (const solve of [assignmentSolver, greedySolver]) {
      const {value} = await Effect.runPromise(solve(contested))
      expect(value.edges).toMatchObject([{left: {key: 'L1'}, right: {key: 'R1'}}])
      expect(value.refused).toMatchObject([
        {node: {key: 'L2'}, why: 'contested', tried: [{candidate: {key: 'R1'}, chosen: false}]},
      ])

      const against = await Effect.runPromise(solve(nothingBuilt))
      expect(against.value.edges).toEqual([])
      expect(
        against.value.refused,
        'a page side holding nothing refuses every design node rather than answering no refusal at all, in the baseline as in the optimal solver, so the inventory above reads unmatched and not unchecked',
      ).toMatchObject([
        {node: {key: 'L1'}, why: 'unscored'},
        {node: {key: 'L2'}, why: 'unscored'},
      ])
    }
  })

  it('selects the baseline through the config, so the comparison is reachable without editing the registry', async () => {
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

describe('running one page under two compositions and reading what each of them found', () => {
  const ROW = 40

  const WIDE = 100

  const TALL = 20

  const written = (content: string): TextRun => ({
    content,
    typography: {
      family: 'Inter',
      weight: 400,
      size: 16,
      lineHeight: 24,
      letterSpacing: 0,
      italic: null,
      style: null,
      postScript: null,
      capHeight: null,
      baseline: null,
    },
    case: 'original',
    align: null,
  })

  const fom = (input: {
    readonly key: string
    readonly y: number
    readonly content: string | null
    readonly children: readonly FomNode[]
  }): FomNode => ({
    key: input.key,
    fingerprint: null,
    name: input.key,
    kind: input.content === null ? 'frame' : 'text',
    box: {x: 0, y: input.y, w: WIDE, h: input.children.length === 0 ? TALL : ROW + TALL},
    text: input.content === null ? null : written(input.content),
    fills: [],
    stroke: null,
    effects: [],
    opacity: null,
    autoLayout: null,
    reflow: null,
    sizing: null,
    constraints: null,
    variables: {},
    ink: null,
    variants: {},
    clips: null,
    radius: null,
    children: input.children,
  })

  const dom = (input: {
    readonly key: string
    readonly y: number
    readonly content: string | null
    readonly children: readonly DomNode[]
  }): DomNode => ({
    key: input.key,
    fingerprint: null,
    tag: input.content === null ? 'div' : 'span',
    box: {x: 0, y: input.y, w: WIDE, h: input.children.length === 0 ? TALL : ROW + TALL},
    text: input.content,
    textBoxes: null,
    rendered: null,
    marks: [],
    role: null,
    label: null,
    children: input.children,
  })

  const holdTree = <Node extends {readonly key: string; readonly children: readonly Node[]}>(
    root: Node,
  ): Tree<Node> => {
    const byKey: Record<string, Node> = {}
    const hold = (node: Node) => {
      byKey[node.key] = node
      for (const child of node.children) hold(child)
    }
    hold(root)
    return {root, byKey}
  }

  const design = holdTree(
    fom({
      key: 'plans',
      y: 0,
      content: null,
      children: [
        fom({key: 'monthly', y: 0, content: 'Monthly', children: []}),
        fom({key: 'annual', y: ROW, content: 'Annual', children: []}),
      ],
    }),
  )

  const rendered = holdTree(
    dom({
      key: 'plans-el',
      y: 0,
      content: null,
      children: [
        dom({key: 'top-el', y: 0, content: 'Annual', children: []}),
        dom({key: 'bottom-el', y: ROW, content: 'Monthly', children: []}),
      ],
    }),
  )

  const styled: CssomNode = {
    key: 'plans-el',
    fingerprint: null,
    declarations: [],
    properties: {},
    container: null,
  }

  const styles: Tree<CssomNode> = {root: styled, byKey: {[styled.key]: styled}}

  const labelled: LabelledPage = {
    page: 'plans-read-by-their-words',
    kind: 'fom-dom',
    left: design,
    right: rendered,
    styles,
    gold: [
      {left: {model: 'fom', key: 'plans'}, right: {model: 'dom', key: 'plans-el'}, claim: 'defended'},
      {left: {model: 'fom', key: 'monthly'}, right: {model: 'dom', key: 'bottom-el'}, claim: 'defended'},
      {left: {model: 'fom', key: 'annual'}, right: {model: 'dom', key: 'top-el'}, claim: 'defended'},
    ],
  }

  const corpus: Corpus = {fit: [], held: [labelled]}

  const ranUnder = (configured: ConfiguredPairing) =>
    Effect.gen(function* run() {
      const composed = yield* composedPairing(configured)
      return {chosen: composed.chosen, report: yield* corpusBench.run({corpus, pairing: composed.pairing, edits: []})}
    })

  it('scores the same page under two text strategies and says which one the words decided for', async () => {
    const [reading, blind] = await Effect.runPromise(Effect.all([ranUnder({}), ranUnder({text: [{use: 'blind'}]})]))
    const contest = await Effect.runPromise(corpusBench.compare({base: blind.report, challenger: reading.report}))

    expect(
      [reading.chosen.text, blind.chosen.text],
      'both runs name the composition they ran, which is what tells two reports of one page apart',
    ).toEqual(['levels', 'blind'])

    expect(
      reading.report.placed,
      'the strategy that reads the words pairs each plan with the row that names it, against the geometry that puts them the other way round',
    ).toEqual({matched: 3, missed: 0, spurious: 0, error: 0})
    expect(
      blind.report.placed,
      'and the strategy that drops them pairs both rows by position and is wrong about both, the frame being all it gets right',
    ).toEqual({matched: 1, missed: 0, spurious: 0, error: 2})

    expect(
      contest,
      'so the comparison of the two reports is decided rather than tied, and it says on which page and by how much',
    ).toEqual({
      pages: [
        {
          page: 'plans-read-by-their-words',
          base: {matched: 1, missed: 0, spurious: 0, error: 2},
          challenger: {matched: 3, missed: 0, spurious: 0, error: 0},
        },
      ],
      won: 1,
      lost: 0,
      tied: 0,
    })
  })
})
