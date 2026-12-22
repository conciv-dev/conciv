import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import type {CssomNode, FomNode, Props, SrcNode} from '../../src/model/nodes.js'
import type {Tree} from '../../src/model/tree.js'
import {nearestCandidates} from '../../src/pairing/candidates.js'
import {designStrategies} from '../../src/pairing/registry.js'
import {measuredScorer} from '../../src/pairing/scorer.js'
import {assignmentSolver} from '../../src/pairing/solver.js'
import {bandStabiliser} from '../../src/pairing/stabiliser.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'
import {CANDIDATES_KEPT, EXACT_LABEL, runPairing, SCORED_LABEL} from '../../src/pairing/pair.js'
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
    readonly component: string
    readonly site: string
    readonly props: Props
    readonly children: readonly SrcNode[]
  }): SrcNode => ({
    key: input.site,
    fingerprint: null,
    site: input.site,
    component: input.component,
    props: input.props,
    source: null,
    children: input.children,
  })

  const BUTTON_SITE = 'src/components/primary-button.tsx:3:1'

  const CARD_SITE = 'src/card/index.tsx:2:1'

  const ONE_NAV = 'src/a/nav.tsx:1:1'

  const OTHER_NAV = 'src/b/nav.tsx:1:1'

  const ROOT_SITE = 'src/root.tsx:1:1'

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
      component: 'PrimaryButton',
      site: BUTTON_SITE,
      props: [{name: 'variant', kind: 'enum', values: ['primary', 'ghost']}],
      children: [],
    })
    const card = src({component: 'Card', site: CARD_SITE, props: [], children: []})
    const one = src({component: 'Nav', site: ONE_NAV, props: [], children: []})
    const other = src({component: 'Nav', site: OTHER_NAV, props: [], children: []})
    const root = src({
      component: 'Document',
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

  const settleWith = (naming: NamedMatcher) =>
    Effect.runPromise(
      runPairing({
        kind: 'fom-src',
        left: designTree(),
        right: sourceTree(),
        seeds: [],
        previous: null,
        explained: null,
        pairing: pairingWith(naming),
        deadline: {ms: 30_000},
        rules: MEASURED_TOLERANCES,
        dialect: NO_DIALECT,
        band: MEASURED_BAND,
        keep: CANDIDATES_KEPT,
        revision: 'r1',
      }),
    )

  it('names a component whose name is close but not equal, refuses the two it cannot tell apart, and beats the exact baseline on the bench', async () => {
    const strategies = designStrategies()

    expect(
      strategies.of('naming').map((one) => one.name),
      'the exact baseline stays registered beside the matcher that has to beat it',
    ).toEqual([SCORED_LABEL, EXACT_LABEL])
    expect(strategies.byDefault('naming').name).toBe(SCORED_LABEL)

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
})
