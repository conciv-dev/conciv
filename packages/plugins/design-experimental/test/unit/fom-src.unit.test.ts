import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {stampEdges} from '../../src/identity/trees.js'
import type {Edge} from '../../src/model/edge.js'
import type {CssomNode, FomNode, Props, SrcNode} from '../../src/model/nodes.js'
import type {PageStamp} from '../../src/page/stamps.js'
import {readOpenedComponent} from '../../src/model/opening.js'
import {reviveMapping, type Mapping} from '../../src/model/mapping.js'
import type {Tree} from '../../src/model/tree.js'
import {nearestCandidates} from '../../src/pairing/candidates.js'
import {designStrategies} from '../../src/pairing/registry.js'
import {measuredScorer} from '../../src/pairing/scorer.js'
import {assignmentSolver, readConfidence} from '../../src/pairing/solver.js'
import {bandStabiliser} from '../../src/pairing/stabiliser.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'
import {CANDIDATES_KEPT, CARRIED_SPINE, EXACT_LABEL, runPairing, SCORED_LABEL} from '../../src/pairing/pair.js'
import type {NamedMatcher} from '../../src/services/matchers.js'
import {corpusBench} from '../utils/bench/bench.js'
import type {LabelledPage} from '../utils/bench/service.js'
import {testMatchers} from '../utils/matchers.js'

describe('pairing a design layer with the component a page has not built yet', () => {
  const BOX = {x: 0, y: 0, w: 120, h: 40}

  const fom = (name: string, children: readonly FomNode[]): FomNode => ({
    key: name,
    fingerprint: null,
    name,
    kind: 'frame',
    box: BOX,
    clips: null,
    radius: null,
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
    children,
  })

  const src = (input: {
    readonly element: string
    readonly site: string
    readonly props: Props
    readonly children: readonly SrcNode[]
  }): SrcNode => ({
    key: input.site,
    fingerprint: null,
    site: input.site,
    component: readOpenedComponent(input.element),
    element: input.element,
    props: input.props,
    source: null,
    children: input.children,
  })

  const BUTTON_SITE = 'src/components/primary-button.tsx:3:1'

  const CARD_SITE = 'src/card/index.tsx:2:1'

  const ONE_NAV = 'src/a/nav.tsx:1:1'

  const OTHER_NAV = 'src/b/nav.tsx:1:1'

  const DOCUMENT = 'document'

  const ROOT_SITE = '/report:12:34'

  const designTree = (): Tree<FomNode> => {
    const button = fom('Primary Button', [])
    const card = fom('Card / Action', [])
    const nav = fom('Nav', [])
    const root = fom('Page', [button, card, nav])
    return {
      root,
      byKey: {Page: root, 'Primary Button': button, 'Card / Action': card, Nav: nav},
    }
  }

  const sourceTree = (): Tree<SrcNode> => {
    const button = src({
      element: 'PrimaryButton',
      site: BUTTON_SITE,
      props: [{name: 'variant', kind: 'enum', values: ['primary', 'ghost']}],
      children: [],
    })
    const card = src({element: 'Card', site: CARD_SITE, props: [], children: []})
    const one = src({element: 'Nav', site: ONE_NAV, props: [], children: []})
    const other = src({element: 'Nav', site: OTHER_NAV, props: [], children: []})
    const root = src({
      element: DOCUMENT,
      site: ROOT_SITE,
      props: [],
      children: [button, card, one, other],
    })
    return {
      root,
      byKey: {
        [ROOT_SITE]: root,
        [BUTTON_SITE]: button,
        [CARD_SITE]: card,
        [ONE_NAV]: one,
        [OTHER_NAV]: other,
      },
    }
  }

  const cssom = (key: string): CssomNode => ({
    key,
    fingerprint: null,
    declarations: [],
    properties: {},
    container: null,
  })

  const styles = (): Tree<CssomNode> => {
    const root = cssom('Page')
    return {root, byKey: {Page: root}}
  }

  const labelled = (): LabelledPage => ({
    page: 'definitions',
    kind: 'fom-src',
    left: designTree(),
    right: sourceTree(),
    styles: styles(),
    gold: [
      {left: {model: 'fom', key: 'Primary Button'}, right: {model: 'src', key: BUTTON_SITE}, claim: 'defended'},
      {left: {model: 'fom', key: 'Card / Action'}, right: {model: 'src', key: CARD_SITE}, claim: 'admissible'},
    ],
  })

  const pairingWith = (naming: NamedMatcher) => ({
    matchers: testMatchers(naming),
    candidates: nearestCandidates,
    scorer: measuredScorer,
    solver: assignmentSolver,
    covers: [],
    stabiliser: bandStabiliser,
  })

  const slotted = (name: string): NamedMatcher => {
    const found = designStrategies().named('naming', name)
    if (found === null) throw new Error(`the naming slot registers no strategy named ${name}`)
    return {named: found.name, use: found.use}
  }

  const settleTrees = (input: {
    readonly naming: NamedMatcher
    readonly left: Tree<FomNode>
    readonly right: Tree<SrcNode>
    readonly previous?: Mapping | null
    readonly carried?: Mapping | null
  }) =>
    Effect.runPromise(
      runPairing({
        kind: 'fom-src',
        left: input.left,
        right: input.right,
        seeds: [],
        previous: input.previous ?? null,
        explained: null,
        carried: input.carried ?? null,
        pairing: pairingWith(input.naming),
        deadline: {ms: 30_000},
        rules: MEASURED_TOLERANCES,
        dialect: NO_DIALECT,
        band: MEASURED_BAND,
        keep: CANDIDATES_KEPT,
        revision: 'r1',
      }),
    )

  const settleWith = (naming: NamedMatcher) => settleTrees({naming, left: designTree(), right: sourceTree()})

  const KIT = 'src/ui/kit.tsx'

  const onePage = (input: {readonly layer: string; readonly elements: readonly string[]}) => {
    const leaf = fom(input.layer, [])
    const root = fom('Page', [leaf])
    const children = input.elements.map((element, at) =>
      src({element, site: `${KIT}:${String(at + 1)}:1`, props: [], children: []}),
    )
    const document = src({element: DOCUMENT, site: ROOT_SITE, props: [], children})
    return {
      left: {root, byKey: {Page: root, [input.layer]: leaf}},
      right: {
        root: document,
        byKey: Object.fromEntries([document, ...children].map((node) => [node.key, node])),
      },
    }
  }

  const soleDesign = (layer: string, beside: readonly string[]) => {
    const leaves = beside.map((name) => fom(name, []))
    const root = fom(layer, leaves)
    return {root, byKey: Object.fromEntries([root, ...leaves].map((node) => [node.key, node]))}
  }

  const soleSource = (element: string) => {
    const child = src({element, site: `${KIT}:1:1`, props: [], children: []})
    const document = src({element: DOCUMENT, site: ROOT_SITE, props: [], children: [child]})
    return {root: document, byKey: {[ROOT_SITE]: document, [child.key]: child}}
  }

  const settleSole = async (input: {
    readonly layer: string
    readonly element: string
    readonly beside: readonly string[]
  }) => {
    const answer = await settleTrees({
      naming: slotted(SCORED_LABEL),
      left: soleDesign(input.layer, input.beside),
      right: soleSource(input.element),
    })
    const [edge] = answer.value.edges.filter((one) => one.left.key === input.layer)
    const standing = answer.value.at({kind: 'fom-src', left: {model: 'fom', key: input.layer}, right: null})
    const orphan = standing !== null && standing.state === 'orphan' ? standing : null
    return {paired: edge?.right.key ?? null, confidence: edge?.confidence ?? null, refused: orphan?.unseparated ?? null}
  }

  const settleOne = async (input: {readonly layer: string; readonly elements: readonly string[]}) => {
    const answer = await settleTrees({naming: slotted(SCORED_LABEL), ...onePage(input)})
    const [edge] = answer.value.edges
    const standing = answer.value.at({kind: 'fom-src', left: {model: 'fom', key: input.layer}, right: null})
    const orphan = standing !== null && standing.state === 'orphan' ? standing : null
    return {
      paired: edge?.right.key ?? null,
      confidence: edge?.confidence ?? null,
      margin: edge?.margin ?? null,
      refused: orphan?.unseparated ?? null,
      weighed: (orphan?.tried ?? []).map((ballot) => readConfidence(ballot.score.total)),
    }
  }

  const BADGE_SITE = 'src/components/ui/badge.tsx:35:5'

  const SCORED_HOP = 0.4

  const SCORED_MARGIN = 0.5

  const stampedPage = (): readonly PageStamp[] => [
    {node: '/badge-a', key: 'kBadge', site: BADGE_SITE, list: null, tag: 'div', parent: null},
    {node: '/badge-b', key: 'kBadge', site: BADGE_SITE, list: 'second', tag: 'div', parent: null},
  ]

  const solvedHop = (input: {readonly layer: string; readonly node: string; readonly confidence: number}): Edge => ({
    kind: 'fom-dom',
    left: {model: 'fom', key: input.layer},
    right: {model: 'dom', key: input.node},
    relation: 'equivalent',
    reason: {by: 'vote', ballots: []},
    confidence: input.confidence,
    margin: SCORED_MARGIN,
    pinned: false,
    moved: null,
  })

  const readSpine = (solved: readonly Edge[]): Mapping =>
    reviveMapping({
      edges: [...solved, ...stampEdges(stampedPage())],
      standings: [],
      revision: 'spine',
      fingerprints: null,
    })

  const projectedDesign = (): Tree<FomNode> => {
    const one = fom('Badge A', [])
    const other = fom('Badge B', [])
    const button = fom('Primary Button', [])
    const root = fom('Page', [one, other, button])
    return {
      root,
      byKey: {Page: root, 'Badge A': one, 'Badge B': other, 'Primary Button': button},
    }
  }

  const projectedSource = (): Tree<SrcNode> => {
    const badge = src({element: 'div', site: BADGE_SITE, props: [], children: []})
    const button = src({element: 'PrimaryButton', site: BUTTON_SITE, props: [], children: []})
    const root = src({element: DOCUMENT, site: ROOT_SITE, props: [], children: [badge, button]})
    return {root, byKey: {[ROOT_SITE]: root, [BADGE_SITE]: badge, [BUTTON_SITE]: button}}
  }

  it('carries every design node the page solve paired onto the one call site that rendered it, claims no more than that scored hop did, and scores a layer name only where no page node was paired to carry anything', async () => {
    const solved = [
      solvedHop({layer: 'Badge A', node: '/badge-a', confidence: SCORED_HOP}),
      solvedHop({layer: 'Badge B', node: '/badge-b', confidence: SCORED_HOP}),
    ]
    const answer = await settleTrees({
      naming: slotted(CARRIED_SPINE),
      left: projectedDesign(),
      right: projectedSource(),
      carried: readSpine(solved),
    })
    const carried = answer.value.edges.filter((edge) => edge.reason.by === 'carried')

    expect(
      carried.map((edge) => [edge.left.key, edge.right.key]).toSorted(),
      'two design nodes rendering from one component is a projection, which a one-to-one assignment cannot say',
    ).toEqual([
      ['Badge A', BADGE_SITE],
      ['Badge B', BADGE_SITE],
    ])
    expect(
      carried.map((edge) => edge.confidence),
      'the stamped hops are certain, so the weakest hop a carried edge passed through is the page solve',
    ).toEqual([SCORED_HOP, SCORED_HOP])
    expect(carried.map((edge) => edge.margin)).toEqual([SCORED_MARGIN, SCORED_MARGIN])
    expect(carried.every((edge) => edge.relation === 'related')).toBe(true)
    expect(carried.map((edge) => (edge.reason.by === 'carried' ? edge.reason.from : null))).toEqual([
      {model: 'dom', key: '/badge-a'},
      {model: 'dom', key: '/badge-b'},
    ])

    const scored = answer.value.edges.filter((edge) => edge.reason.by === 'vote')

    expect(
      scored.map((edge) => [edge.left.key, edge.right.key]),
      'the layer the page solve never paired is the only one left with nothing to carry, so it is scored by name',
    ).toEqual([['Primary Button', BUTTON_SITE]])
    expect(
      scored.every((edge) => edge.right.key !== BADGE_SITE),
      'a candidate that opens a bare element names no component, so nothing scores against it',
    ).toBe(true)

    const carriedCertainly = await settleTrees({
      naming: slotted(CARRIED_SPINE),
      left: projectedDesign(),
      right: projectedSource(),
      carried: readSpine(solved.map((edge) => ({...edge, confidence: 1, margin: 1}))),
    })

    expect(
      carriedCertainly.value.edges.filter((edge) => edge.reason.by === 'carried').map((edge) => edge.confidence),
      'a chain of certain hops is certain, so the bound is the weakest hop and not a penalty on carrying',
    ).toEqual([1, 1])

    const nothingCarried = await settleTrees({
      naming: slotted(CARRIED_SPINE),
      left: projectedDesign(),
      right: projectedSource(),
      carried: null,
    })

    expect(
      nothingCarried.value.edges.map((edge) => [edge.left.key, edge.right.key]),
      'with no spine to carry, the matcher falls back to the name score for every layer',
    ).toEqual([
      ['Badge A', BADGE_SITE],
      ['Primary Button', BUTTON_SITE],
    ])
  })

  it('names a component whose name is close but not equal, refuses the two it cannot tell apart, and beats the exact baseline on the bench', async () => {
    const strategies = designStrategies()

    expect(
      strategies.of('naming').map((one) => one.name),
      'the exact baseline stays registered beside the matcher that has to beat it',
    ).toEqual([CARRIED_SPINE, SCORED_LABEL, EXACT_LABEL])
    expect(strategies.byDefault('naming').name).toBe(CARRIED_SPINE)

    const scored = await settleWith(slotted(SCORED_LABEL))
    const paired = new Map(scored.value.edges.map((edge) => [edge.left.key, edge.right.key]))

    expect([...paired.entries()].toSorted()).toEqual([
      ['Card / Action', CARD_SITE],
      ['Primary Button', BUTTON_SITE],
    ])

    const [button] = scored.value.edges.filter((edge) => edge.left.key === 'Primary Button')

    expect(button?.reason.by).toBe('vote')
    expect(button?.confidence).toBeGreaterThan(0)
    expect(button?.confidence, 'a close name is evidence, never proof').toBeLessThan(1)
    expect(button?.margin).toBeGreaterThan(MEASURED_BAND.margin)

    const ambiguous = scored.value.at({kind: 'fom-src', left: {model: 'fom', key: 'Nav'}, right: null})

    expect(ambiguous?.state, 'two components of the same name under two files separate nothing').toBe('orphan')
    expect(
      ambiguous !== null && ambiguous.state === 'orphan' ? ambiguous.tried.map((ballot) => ballot.candidate.key) : [],
    ).toEqual([ONE_NAV, OTHER_NAV])

    const exact = await settleWith(slotted(EXACT_LABEL))

    expect(exact.value.edges, 'the baseline refuses every name it does not carry twice over').toEqual([])

    const contest = await Effect.runPromise(
      Effect.gen(function* run() {
        const base = yield* corpusBench.run({
          corpus: {fit: [labelled()], held: []},
          pairing: pairingWith(slotted(EXACT_LABEL)),
          edits: [],
        })
        const challenger = yield* corpusBench.run({
          corpus: {fit: [labelled()], held: []},
          pairing: pairingWith(slotted(SCORED_LABEL)),
          edits: [],
        })
        return yield* corpusBench.compare({base, challenger})
      }),
    )

    expect(contest.won).toBe(1)
    expect(contest.lost).toBe(0)
  })

  it('accepts a sole layer whose only candidate carries its name, decides it the same however many unrelated layers stand beside it, and still refuses a sole candidate that agrees on almost nothing', async () => {
    const SOLE_CANDIDATE = `${KIT}:1:1`

    const BESIDE = ['Footer', 'Hero Media', 'Pricing Table']

    const alone = await settleSole({layer: 'Button', element: 'Button', beside: []})

    expect(
      [alone.paired, alone.refused],
      'one layer against one candidate of the same name is a pair, and the refusal price of the two sides cannot outbid it',
    ).toEqual([SOLE_CANDIDATE, null])
    expect(alone.confidence).toBeCloseTo(0.6321, 4)

    const beside = await Promise.all(
      BESIDE.map((unused, at) => settleSole({layer: 'Button', element: 'Button', beside: BESIDE.slice(0, at + 1)})),
    )

    expect(
      beside.map((one) => one.paired),
      'what else the design holds is not evidence about this pair, so the layers beside it never decide it',
    ).toEqual(BESIDE.map(() => SOLE_CANDIDATE))
    expect(beside.map((one) => one.confidence)).toEqual(BESIDE.map(() => alone.confidence))

    const weak = await settleSole({layer: 'Hero', element: 'Footer', beside: []})

    expect(
      weak.paired,
      'the price no longer refuses a sole pair, so the floor is what has to refuse this one',
    ).toBeNull()
    expect(weak.refused?.failed).toEqual(['confidence'])
    expect(weak.refused?.confidence).toBeCloseTo(0.2212, 4)
  })

  it('scores a layer against the component a candidate names, never against the element it opens, and says which band test a pair it cannot stand behind failed', async () => {
    const SOLE_CANDIDATE = `${KIT}:1:1`

    const perfect = await settleOne({layer: 'Button', elements: ['Button']})

    expect(
      [perfect.paired, perfect.refused],
      'one layer, one candidate and the same name is a pair the band stands behind, with nothing refused',
    ).toEqual([SOLE_CANDIDATE, null])
    expect(perfect.confidence, 'an agreeing name is evidence, never proof').toBeCloseTo(0.6321, 4)
    expect(perfect.margin).toBe(1)

    const opened = await settleOne({layer: 'Pricing Section', elements: ['section']})

    expect(
      [opened.paired, opened.weighed],
      'a candidate that names no component carries no name to score, so the layer has nothing to be paired with',
    ).toEqual([null, []])
    expect(
      opened.refused,
      'the band refused nothing here: the element never reached it, which is a miss and not a failed test',
    ).toBeNull()

    const named = await settleOne({layer: 'Primary Button', elements: ['Button']})
    const partly = await settleOne({layer: 'Primary CTA Button', elements: ['Button']})

    expect([named.paired, partly.paired], 'a real component name is admitted however long the layer name is').toEqual([
      SOLE_CANDIDATE,
      SOLE_CANDIDATE,
    ])
    expect(named.confidence).toBeCloseTo(0.4262, 4)
    expect(partly.confidence, 'a longer layer name scores lower on the same component and is still named').toBeCloseTo(
      0.3653,
      4,
    )
    expect(
      [named.confidence, partly.confidence].every((one) => (one ?? 0) >= MEASURED_BAND.confidence),
      'the floor admits both components the layers name',
    ).toBe(true)

    const weak = await settleOne({layer: 'Hero', elements: ['Footer']})

    expect(weak.paired, 'a lone candidate that agrees on almost nothing is not a pair').toBeNull()
    expect(weak.refused?.failed, 'the margin says nothing about a singleton, so only the floor can refuse it').toEqual([
      'confidence',
    ])
    expect([weak.refused?.confidence, weak.refused?.margin]).toEqual([weak.weighed[0], 1])
    expect(weak.refused?.confidence).toBeCloseTo(0.2212, 4)

    const twinned = await settleOne({layer: 'Hero', elements: ['Footer', 'Poster']})

    expect(
      twinned.refused?.failed,
      'a pair that is neither separated from its runner up nor evident on its own says both, not one',
    ).toEqual(['confidence', 'margin'])
    expect(twinned.refused?.confidence).toBeCloseTo(0.2212, 4)
    expect(twinned.refused?.margin, 'two candidates the layer cannot tell apart leave no margin at all').toBe(0)
  })
})
