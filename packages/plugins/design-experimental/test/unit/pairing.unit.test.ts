import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import type {Ref} from '../../src/model/ref.js'
import type {Tree} from '../../src/model/tree.js'
import {element, framed} from '../utils/nodes.js'
import {everyNodeApart} from '../utils/paired.js'
import {SeedSchema} from '../../src/model/seed.js'
import {composedPairing} from '../utils/pairing.js'
import {rowsOfMapping} from '../../src/store/rows.js'
import {NOTHING_INVERTS} from '../../src/pairing/settled.js'
import {bandStabiliser} from '../../src/pairing/stabiliser.js'
import {nearestCandidates} from '../../src/pairing/candidates.js'
import {FLAT_ASSIGNMENT, testMatchers} from '../utils/matchers.js'
import {designStrategies, GUMTREE} from '../../src/pairing/registry.js'
import {BandSchema, edgeStanding, reviveMapping} from '../../src/model/mapping.js'
import type {CssomNode, DomNode, FomNode, SrcNode} from '../../src/model/nodes.js'
import {assignmentSolver, readMargin, readVoted} from '../../src/pairing/solver.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'
import {COVER_JOINED, type Edge, EdgeKindSchema, type Score, ScoreSchema} from '../../src/model/edge.js'
import {CANDIDATES_KEPT, CARRIED_SEEDS, IDENTICAL_KEYS, runPairing, SCORED_LABEL} from '../../src/pairing/pair.js'

describe('the pairing inputs', () => {
  it('reads a margin that says which side the runner-up is on, and nothing where there is no best to measure against', () => {
    const best = 2
    const alone = readMargin({best, second: 0})
    const halfway = readMargin({best, second: 1})
    const beaten = readMargin({best, second: 3})
    const opposed = readMargin({best, second: -2})

    expect(alone, 'a pair nothing else bid for keeps the whole of its best').toBe(1)
    expect(halfway).toBe(0.5)
    expect(beaten, 'a pair its own runner-up outscored reads below nothing, not nothing').toBeLessThan(0)
    expect(opposed, 'and a runner-up the evidence opposes reads wider than one, not the same as alone').toBeGreaterThan(
      alone,
    )
    expect(readMargin({best: 0, second: -1}), 'with no positive best there is no ratio to read').toBe(0)
  })

  it('uses every score for the spread and only another object for the runner-up', () => {
    const vote = ([best, ...others]: [number, ...number[]]) =>
      readVoted({
        kind: 'fom-dom',
        left: {model: 'fom', key: 'card'},
        right: {model: 'dom', key: '0'},
        total: best,
        ballots: [best, ...others].map((total, index) => ({
          candidate: {model: 'dom', key: String(index)},
          score: {total, terms: {}},
          chosen: index === 0,
        })),
        differs: (candidate) => candidate.key !== '1',
      })

    const edge = vote([5, 4, 3, 0])

    expect(edge.margin).toBeCloseTo(0.4)
    expect(edge.eccentricity).toBeCloseTo(2 / Math.sqrt(3.5))
    expect(vote([15, 13, 11, 5]).eccentricity).toBeCloseTo(2 / Math.sqrt(3.5))
    expect(vote([3, 4, 5, 0]).eccentricity).toBeCloseTo(-2 / Math.sqrt(3.5))
    expect(vote([4, 4, 4]).eccentricity).toBe(0)
  })

  it('weighs a seed in range, counts a band in whole runs, names its terms, and keeps what a refusal beat', async () => {
    const seed = {left: {model: 'fom', key: 'n1'}, right: {model: 'dom', key: 'e1'}, why: {by: 'stamp'}}
    expect(SeedSchema.safeParse({...seed, weight: 4}).success).toBe(true)
    expect(
      SeedSchema.safeParse({...seed, weight: 0}).success,
      'a seed carrying no weight is a declaration about which two things to compare rather than evidence about them, and the candidacy keeps an asserted partner on the declaration alone, so weighting it would only inflate the confidence and the margin the band reads to catch a wrong anchor',
    ).toBe(true)
    expect(
      SeedSchema.safeParse({...seed, weight: -4}).success,
      'nothing is the floor all the same: a seed that argues against its own pair is not a weight the scorer has a meaning for',
    ).toBe(false)
    expect(SeedSchema.safeParse({...seed, weight: Number.POSITIVE_INFINITY}).success).toBe(false)

    const band = {incumbent: 0.05, margin: 0.1, confidence: 0.5, scored: 0.77, retire: 3}
    expect(BandSchema.safeParse({...band, mint: 2}).success).toBe(true)
    expect(BandSchema.safeParse({...band, mint: 1.5}).success).toBe(false)
    expect(BandSchema.safeParse({...band, mint: -1}).success).toBe(false)

    expect(ScoreSchema.safeParse({total: 2, terms: {overlap: 2}}).success).toBe(true)
    expect(ScoreSchema.safeParse({total: 2, terms: {'': 2}}).success).toBe(false)

    const LEFT: Ref = {model: 'fom', key: 'n1'}
    const RIGHT: Ref = {model: 'dom', key: 'e1'}
    const SCORE: Score = {total: 1, terms: {overlap: 1}}
    const REFUSED_PRICE = 10
    const solved = await Effect.runPromise(
      assignmentSolver({
        costs: {left: [LEFT], right: [RIGHT], of: () => [RIGHT], at: () => SCORE, differs: everyNodeApart},
        refuse: () => REFUSED_PRICE,
        deadline: {ms: 30_000},
      }),
    )

    expect(solved.complete).toBe(true)
    expect(solved.value.edges).toEqual([])
    expect(solved.value.refused).toEqual([
      {
        node: LEFT,
        tried: [{candidate: RIGHT, score: SCORE, chosen: false}],
        eccentricity: 0,
        unseparated: null,
        why: 'priced-out',
        prices: {candidateKey: RIGHT.key, score: SCORE.total, left: REFUSED_PRICE, right: REFUSED_PRICE, gain: -19},
      },
    ])

    const unscored = await Effect.runPromise(
      assignmentSolver({
        costs: {left: [LEFT], right: [RIGHT], of: () => [], at: () => null, differs: everyNodeApart},
        refuse: () => REFUSED_PRICE,
        deadline: {ms: 30_000},
      }),
    )

    expect(
      unscored.value.refused,
      'a node the solve scored nothing against is refused for a different reason than one whose candidates it scored and did not take, and the two are told apart by the ballots each row carries',
    ).toEqual([{node: LEFT, tried: [], unseparated: null, why: 'unscored'}])

    const nothingToPairWith = await Effect.runPromise(
      assignmentSolver({
        costs: {left: [LEFT], right: [], of: () => [], at: () => null, differs: everyNodeApart},
        refuse: () => REFUSED_PRICE,
        deadline: {ms: 30_000},
      }),
    )

    expect(
      nothingToPairWith.value.refused,
      'a side with nothing to pair against refuses every node it was asked about, because the matcher looked and found no counterpart, and answering with no refusal at all would leave the caller a silence that reads as a page nobody measured',
    ).toEqual([{node: LEFT, tried: [], unseparated: null, why: 'unscored'}])

    const mapping = await Effect.runPromise(
      bandStabiliser({
        kind: 'fom-dom',
        fresh: solved.value.edges,
        refused: solved.value.refused,
        previous: null,
        band: {...band, mint: 2},
        revision: 'r1',
        inverts: NOTHING_INVERTS,
      }),
    )
    const standing = mapping.at({kind: 'fom-dom', left: LEFT, right: null})

    expect(standing).toMatchObject({
      state: 'orphan',
      why: 'priced-out',
      tried: [{candidate: RIGHT, score: SCORE, chosen: false}],
      prices: {gain: -19},
    })
    const ABOVE: Ref = {model: 'dom', key: 'e0'}
    const incumbent: Edge = {
      kind: 'fom-dom',
      left: LEFT,
      right: ABOVE,
      relation: 'equivalent',
      reason: {by: 'vote', ballots: []},
      confidence: 1,
      margin: 1,
      moved: null,
    }
    const challenger: Edge = {...incumbent, right: RIGHT, margin: 0}
    const settleAgainst = (inverts: Parameters<typeof bandStabiliser>[0]['inverts']) =>
      Effect.runPromise(
        bandStabiliser({
          kind: 'fom-dom',
          fresh: [challenger],
          refused: [],
          previous: reviveMapping({
            edges: [incumbent],
            standings: [{at: edgeStanding(incumbent), standing: {state: 'tentative', edge: incumbent, runs: 1}}],
            revision: 'r1',
            fingerprints: null,
          }),
          band: {...band, mint: 2},
          revision: 'r2',
          inverts,
        }),
      )
    const underTheBand = await settleAgainst(NOTHING_INVERTS)
    const inverting = await settleAgainst((pair) => (pair.right === ABOVE.key ? 'e0 sits above its parent pair' : null))

    expect(underTheBand.edges.map((edge) => edge.right)).toEqual([ABOVE])
    expect(inverting.edges.map((edge) => edge.right)).toEqual([RIGHT])

    const MEMBER: Ref = {model: 'fom', key: 'badge'}
    const covered: Edge = {
      kind: 'fom-dom',
      left: MEMBER,
      right: ABOVE,
      relation: 'part-of',
      reason: {by: 'carried', from: LEFT},
      confidence: 1,
      margin: 1,
      moved: null,
      cover: {id: `dom:${ABOVE.key}`, level: COVER_JOINED},
    }
    const settleOver = (fresh: readonly Edge[]) =>
      Effect.runPromise(
        bandStabiliser({
          kind: 'fom-dom',
          fresh,
          refused: [],
          previous: reviveMapping({
            edges: [covered],
            standings: [{at: edgeStanding(covered), standing: {state: 'matched', edge: covered, runs: 2}}],
            revision: 'r1',
            fingerprints: null,
          }),
          band: {...band, mint: 2},
          revision: 'r2',
          inverts: NOTHING_INVERTS,
        }),
      )
    const COVERLESS = {project: 'site', route: '/', design: {file: 'design', node: 'frame'}}
    const retired = await settleOver([])
    const held = await settleOver([{...covered, right: RIGHT, margin: 0, reason: {by: 'vote', ballots: []}}])

    expect(
      rowsOfMapping(retired, COVERLESS),
      'a pair that retires leaves the cover it was decided in behind, because a cover groups the seats of one run and a lost pair sits in none of them',
    ).toMatchObject([{state: 'lost', missing: 1, coverId: null, coverLevel: null}])
    expect(
      rowsOfMapping(held, COVERLESS),
      'and an incumbent kept over a challenger under the band is seated again in this run, not in the cover it was decided in last run',
    ).toMatchObject([{state: 'matched', rightKey: ABOVE.key, coverId: null, coverLevel: null}])
    const composed = await Effect.runPromise(composedPairing())
    const PAIRING = {...composed.pairing, matchers: testMatchers()}

    const BOX = {x: 0, y: 0, w: 10, h: 10}

    const dom = (key: string, children: readonly DomNode[]): DomNode => ({
      key,
      fingerprint: null,
      tag: 'div',
      box: BOX,
      text: null,
      textBoxes: null,
      rendered: null,
      marks: [],
      role: null,
      label: null,
      children,
    })

    const cssom = (key: string): CssomNode => ({
      key,
      fingerprint: null,
      declarations: [],
      properties: {},
      container: null,
    })

    const fom = (name: string, children: readonly FomNode[]): FomNode => ({
      key: name,
      fingerprint: null,
      name,
      kind: children.length === 0 ? 'text' : 'frame',
      box: BOX,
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

    const src = (component: string, children: readonly SrcNode[]): SrcNode => ({
      key: component,
      fingerprint: null,
      site: `app.tsx:1:${String(children.length)}`,
      component,
      element: component,
      props: [],
      source: null,
      children,
    })

    const designTree = (): Tree<FomNode> => {
      const leaf = fom('Button', [])
      const root = fom('Page', [leaf])
      return {root, byKey: {Page: root, Button: leaf}}
    }

    const sourceTree = (): Tree<SrcNode> => {
      const leaf = src('Button', [])
      const root = src('Document', [leaf])
      return {root, byKey: {Document: root, Button: leaf}}
    }

    const settleWith = (input: {
      readonly kind: Parameters<typeof runPairing>[0]['kind']
      readonly left: Parameters<typeof runPairing>[0]['left']
      readonly right: Parameters<typeof runPairing>[0]['right']
      readonly seeds?: Parameters<typeof runPairing>[0]['seeds']
      readonly carried?: Parameters<typeof runPairing>[0]['carried']
    }) =>
      Effect.runPromise(
        runPairing({
          kind: input.kind,
          left: input.left,
          right: input.right,
          seeds: input.seeds ?? [],
          previous: null,
          explained: null,
          carried: input.carried ?? null,
          pairing: PAIRING,
          deadline: {ms: 30_000},
          rules: MEASURED_TOLERANCES,
          dialect: NO_DIALECT,
          band: MEASURED_BAND,
          keep: CANDIDATES_KEPT,
          revision: 'r1',
        }),
      )

    const strategies = designStrategies()

    expect(strategies.listed.filter((one) => one.byDefault).map((one) => `${one.slot}:${one.name}`)).toEqual([
      'nearness:modal-centre-offset',
      'nearness:normalized-gaussian-wasserstein',
      'assignment:minimum-weight-edge-cover',
      'assignment:jonker-volgenant',
      'text:levels',
      'structure:flat-assignment',
      'naming:carried-spine',
    ])
    expect(strategies.of('nearness').map((one) => one.name)).toEqual([
      'normalized-gaussian-wasserstein',
      'intersection-over-union',
    ])
    expect(strategies.of('assignment').map((one) => one.name)).toEqual(['jonker-volgenant', 'greedy-nearest-first'])
    expect(strategies.of('text').map((one) => `${one.name}:${one.use}`)).toEqual([
      'levels:levels',
      'blind:blind',
      'dice:dice',
      'none:none',
      'frequency:frequency',
    ])
    const [firstRegisteredText] = strategies.of('text')
    expect(
      firstRegisteredText?.name,
      'the slot lists the strategy it hands out first, so a reader of the list and the scorer agree',
    ).toBe(strategies.byDefault('text').name)
    expect(strategies.of('structure').map((one) => one.name)).toEqual(['flat-assignment', 'gumtree'])
    expect(strategies.named('structure', 'gumtree')?.cites).toContain('Falleri')
    expect(strategies.named('assignment', 'jonker-volgenant')?.cites).toContain('Jonker')
    expect(strategies.named('nearness', 'intersection-over-union')?.cites).toContain('Jaccard')
    expect(strategies.named('assignment', 'nothing-registered')).toBeNull()
    expect(strategies.readStages('nearness').map((one) => one.name)).toEqual([
      'modal-centre-offset',
      'voted-centre-offset',
    ])
    expect(strategies.readStages('assignment')).toEqual([])
    expect(strategies.namedStage('nearness', 'voted-centre-offset')?.cites).toContain('Lowe')
    expect(strategies.namedStage('nearness', 'nothing-registered')).toBeNull()

    const leaf = dom('1', [])
    const top = dom('0', [leaf])
    const page = {root: top, byKey: {0: top, 1: leaf}}
    const style = cssom('0')
    const styles = {root: style, byKey: {0: style, 1: cssom('1')}}
    const joined = await settleWith({kind: 'dom-cssom', left: page, right: styles})

    const kinds = EdgeKindSchema.options

    expect(
      kinds.map((kind) => `${kind}:${testMatchers().of(kind).named}`),
      'every kind names the strategy that decided it, so a run records the truth per kind',
    ).toEqual([
      `fom-com:${CARRIED_SEEDS}`,
      `fom-dom:${FLAT_ASSIGNMENT}`,
      `fom-src:${SCORED_LABEL}`,
      `fom-fom:${GUMTREE}`,
      `dom-dom:${CARRIED_SEEDS}`,
      `com-dom:${CARRIED_SEEDS}`,
      `com-src:${CARRIED_SEEDS}`,
      `dom-cssom:${IDENTICAL_KEYS}`,
    ])
    expect(joined.value.edges.map((edge) => edge.reason.by)).toEqual(['cascade', 'cascade'])
    expect(joined.value.edges.every((edge) => edge.confidence === 1 && edge.margin === 1)).toBe(true)

    const named = await settleWith({kind: 'fom-src', left: designTree(), right: sourceTree()})
    const [byName] = named.value.edges

    expect(named.value.edges).toHaveLength(1)
    expect(byName?.reason.by).toBe('vote')
    expect(byName?.right).toEqual({model: 'src', key: 'Button'})
    expect(byName?.confidence).toBeLessThan(1)
    expect(byName?.margin).toBe(1)

    const revised = await settleWith({kind: 'fom-fom', left: designTree(), right: designTree()})

    expect(revised.value.edges.map((edge) => edge.left.key).toSorted()).toEqual(['Button', 'Page'])
    expect(revised.value.edges.every((edge) => edge.reason.by === 'vote')).toBe(true)

    const spine = await settleWith({
      kind: 'com-dom',
      left: {root: top, byKey: {0: top}},
      right: page,
      seeds: [{left: {model: 'com', key: 'a'}, right: {model: 'dom', key: '0'}, weight: 1, why: {by: 'stamp'}}],
    })

    expect(spine.value.edges.map((edge) => edge.reason)).toEqual([{by: 'stamp'}])
    expect(spine.value.edges.every((edge) => edge.confidence === 1 && edge.margin === 1)).toBe(true)

    const unknown = await settleWith({kind: 'fom-com', left: designTree(), right: designTree()})

    expect(unknown.value.edges).toEqual([])
    expect(unknown.complete).toBe(false)
    expect(unknown.pending.map((ref) => ref.key).toSorted()).toEqual(['Button', 'Page'])
  })
})

describe('distinct fills on otherwise identical siblings', () => {
  it('recovers the shifted row only when the colours agree in sibling order', async () => {
    const colors = [
      {r: 246, g: 66, b: 78},
      {r: 255, g: 197, b: 81},
      {r: 21, g: 131, b: 72},
    ]
    const row = {x: 0, y: 0, w: 177, h: 4}
    const shapes = colors.map((color, at): FomNode => ({
      ...framed({
        key: `shape${at}`,
        kind: 'vector',
        box: {x: 5.38 + 6.69 * at, y: 0, w: 4.46, h: 4.46},
        text: null,
        children: [],
      }),
      fills: [{layer: 'solid', color: {...color, a: 1, token: null}}],
    }))
    const spans = colors.map((_, at) =>
      element({key: `span${at}`, tag: 'span', box: {x: 6 * at, y: 0, w: 4, h: 4}, text: null, children: []}),
    )
    const withChildren = (root: DomNode | FomNode) => ({
      root,
      byKey: Object.fromEntries([root, ...root.children].map((node) => [node.key, node])),
    })
    const left = withChildren(framed({key: 'row', kind: 'frame', box: row, text: null, children: shapes}))
    const right = withChildren(element({key: 'bar', tag: 'div', box: row, text: null, children: spans}))
    const style: CssomNode = {key: 'bar', fingerprint: null, declarations: [], properties: {}, container: null}
    const {pairing} = await Effect.runPromise(composedPairing())
    const pairRow = async (backgrounds: typeof colors) => {
      const painted = backgrounds.map(({r, g, b}, at) => ({
        ...style,
        key: `span${at}`,
        properties: {'background-color': `rgb(${r}, ${g}, ${b})`},
      }))
      const paired = await Effect.runPromise(
        runPairing({
          kind: 'fom-dom',
          left,
          right,
          styles: {root: style, byKey: Object.fromEntries([style, ...painted].map((node) => [node.key, node]))},
          seeds: [],
          previous: null,
          explained: null,
          carried: null,
          pairing,
          deadline: {ms: 30_000},
          rules: MEASURED_TOLERANCES,
          dialect: NO_DIALECT,
          band: MEASURED_BAND,
          keep: CANDIDATES_KEPT,
          revision: 'r1',
        }),
      )
      return paired.value.edges.filter((edge) => edge.left.key !== 'row')
    }
    const seats = (edges: readonly Edge[]) => edges.map((edge) => [edge.left.key, edge.right.key])
    const unpainted = await pairRow([])
    expect(seats(unpainted)).toEqual([
      ['shape0', 'span1'],
      ['shape1', 'span2'],
    ])
    expect(await pairRow(colors.map(() => ({r: 246, g: 66, b: 78})))).toEqual(unpainted)
    expect(await pairRow([...colors.slice(1), ...colors.slice(0, 1)])).toEqual(unpainted)
    const painted = await pairRow(colors)
    expect(seats(painted)).toEqual([
      ['shape0', 'span0'],
      ['shape1', 'span1'],
      ['shape2', 'span2'],
    ])
    for (const edge of painted) {
      expect(edge.margin).toBeGreaterThanOrEqual(MEASURED_BAND.margin)
      const winner = edge.reason.by === 'vote' ? edge.reason.ballots.find((ballot) => ballot.chosen) : null
      expect(winner?.score.terms.color).toBeGreaterThan(0)
    }
  })
})

describe('a seeded pair the nearness stage would have culled', () => {
  it('survives the cull when the geometry no longer agrees, because a seed is evidence and not a constraint the stage may overrule', async () => {
    const HERE = {x: 0, y: 0, w: 120, h: 40}
    const FAR = {x: 900, y: 600, w: 40, h: 12}

    const moved = framed({key: 'moved', kind: 'frame', box: HERE, text: null, children: []})
    const left: Tree<FomNode> = {root: moved, byKey: {moved}}

    const near = element({key: 'near', tag: 'div', box: HERE, text: null, children: []})
    const far = element({key: 'far', tag: 'div', box: FAR, text: null, children: []})
    const page = element({key: 'page', tag: 'main', box: HERE, text: null, children: [near, far]})
    const right: Tree<DomNode> = {root: page, byKey: {page, near, far}}

    const ONE_CANDIDATE = 1
    const asserted = {
      left: {model: 'fom', key: 'moved'},
      right: {model: 'dom', key: 'far'},
      weight: 4,
      why: {by: 'stamp'},
    } as const

    const unseeded = await Effect.runPromise(
      nearestCandidates({left, right, seeds: [], keep: ONE_CANDIDATE, bin: MEASURED_TOLERANCES.lengthPx}),
    )
    expect(
      unseeded.of({model: 'fom', key: 'moved'}),
      'without a seed the stage keeps the node that sits where the design sits and drops the one that moved',
    ).not.toContainEqual({model: 'dom', key: 'far'})

    const seeded = await Effect.runPromise(
      nearestCandidates({left, right, seeds: [asserted], keep: ONE_CANDIDATE, bin: MEASURED_TOLERANCES.lengthPx}),
    )
    expect(
      seeded.of({model: 'fom', key: 'moved'}),
      'the asserted partner reaches the solver however far it moved, which is the only case an anchor exists for',
    ).toContainEqual({model: 'dom', key: 'far'})
  })
})

describe('the candidate shortlist of a design node the design served as a leaf', () => {
  it('keeps the page node that sits where it sits, because a childless instance states nothing about what it holds', async () => {
    const ROW = {x: 0, y: 0, w: 300, h: 32}
    const TITLE = {x: 0, y: 0, w: 150, h: 32}
    const BADGE = {x: 170, y: 0, w: 130, h: 28}

    const title = framed({key: 'title', kind: 'text', box: TITLE, text: 'Pro Plus', children: []})
    const badge = framed({key: 'badge', kind: 'instance', box: BADGE, text: null, children: []})
    const row = framed({key: 'row', kind: 'frame', box: ROW, text: null, children: [title, badge]})
    const left: Tree<FomNode> = {root: row, byKey: {row, title, badge}}

    const heading = element({key: 'heading', tag: 'h2', box: TITLE, text: 'Pro Plus', children: []})
    const span = element({key: 'span', tag: 'span', box: BADGE, text: 'Recommend', children: []})
    const wrapper = element({key: 'wrapper', tag: 'div', box: ROW, text: null, children: [heading, span]})
    const right: Tree<DomNode> = {root: wrapper, byKey: {wrapper, heading, span}}

    const ONE_CANDIDATE = 1
    const candidacy = await Effect.runPromise(
      nearestCandidates({left, right, seeds: [], keep: ONE_CANDIDATE, bin: MEASURED_TOLERANCES.lengthPx}),
    )

    expect(
      candidacy.of({model: 'fom', key: 'badge'}),
      'the badge is served as a childless instance, so the family term does not vote and the page node at its own box wins',
    ).toEqual([{model: 'dom', key: 'span'}])
    expect(
      candidacy.of({model: 'fom', key: 'row'}),
      'a container the design did serve its children for still keeps the container it sits on',
    ).toEqual([{model: 'dom', key: 'wrapper'}])
    expect(candidacy.of({model: 'fom', key: 'title'})).toEqual([{model: 'dom', key: 'heading'}])
  })
})

describe('what the nearness stage dropped', () => {
  it('keeps the page element a design wrapper only holds the label of, and says of every candidate it dropped what it weighed and what it kept down to', async () => {
    const label = framed({
      key: 'label',
      kind: 'text',
      box: {x: 110, y: 14, w: 76, h: 20},
      text: 'Get started',
      children: [],
    })
    const buttons = framed({
      key: 'buttons',
      kind: 'frame',
      box: {x: 8, y: 0, w: 279, h: 48},
      text: null,
      children: [label],
    })
    const feature = framed({
      key: 'feature',
      kind: 'frame',
      box: {x: 8, y: 300, w: 279, h: 24},
      text: null,
      children: [],
    })
    const card = framed({
      key: 'card',
      kind: 'frame',
      box: {x: 0, y: 0, w: 300, h: 400},
      text: null,
      children: [buttons, feature],
    })
    const left: Tree<FomNode> = {root: card, byKey: {card, buttons, label, feature}}

    const button = element({
      key: 'button',
      tag: 'button',
      box: {x: 9, y: 58, w: 277, h: 50},
      text: 'Get started',
      children: [],
    })
    const near = element({key: 'near', tag: 'div', box: {x: 8, y: 4, w: 279, h: 24}, text: null, children: []})
    const row = element({key: 'row', tag: 'div', box: {x: 8, y: 300, w: 279, h: 24}, text: null, children: []})
    const page = element({
      key: 'page',
      tag: 'div',
      box: {x: 0, y: 0, w: 300, h: 400},
      text: null,
      children: [near, button, row],
    })
    const right: Tree<DomNode> = {root: page, byKey: {page, near, button, row}}

    const KEEP = 1
    const candidacy = await Effect.runPromise(
      nearestCandidates({left, right, seeds: [], keep: KEEP, bin: MEASURED_TOLERANCES.lengthPx}),
    )
    const kept = candidacy.of({model: 'fom', key: 'buttons'})
    const dropped = candidacy.culled.filter((one) => one.left.key === 'buttons')

    expect(
      kept,
      'the wrapper carries nothing of its own, so the family and text it is weighed on are its only child’s, and the element that renders that text is kept although a container sits nearer',
    ).toContainEqual({model: 'dom', key: 'button'})
    expect(dropped.map((one) => one.candidate.key)).toEqual(['page'])

    const missed = dropped[0]

    expect(missed?.considered).toBe(Object.keys(right.byKey).length)
    expect(missed?.kept).toBe(kept.length)
    expect(missed?.dropped).toBe(Object.keys(right.byKey).length - kept.length)
    expect(missed?.promise).toBeLessThan(missed?.cutoff ?? 0)
    expect(missed?.rank).toBeGreaterThan(KEEP)
  })
})

describe('a design the page does not implement', () => {
  it('seats nothing against an unrelated page and still seats every node against the page built from it', async () => {
    const MEMBERS = [
      {at: 'logan', name: 'Logan Dang', role: 'WordPress Developer', tall: 168},
      {at: 'ana', name: 'Ana Belic', role: 'Social Media Specialist', tall: 336},
      {at: 'brian', name: 'Brian Hanley', role: 'Product Designer', tall: 280},
      {at: 'darko', name: 'Darko Stankovic', role: 'UI Designer', tall: 112},
      {at: 'mira', name: 'Mira Fontaine', role: 'Brand Strategist', tall: 224},
      {at: 'noah', name: 'Noah Whitfield', role: 'Motion Designer', tall: 196},
      {at: 'priya', name: 'Priya Raman', role: 'Frontend Engineer', tall: 308},
      {at: 'tomas', name: 'Tomas Alvarez', role: 'Copywriter', tall: 140},
    ]

    const COLUMN = 300

    const card = (at: number) => ({x: at * COLUMN, y: 80, w: 280, h: 420})

    const design = (): Tree<FomNode> => {
      const cards = MEMBERS.map((member, at) =>
        framed({
          key: member.at,
          kind: 'frame',
          box: card(at),
          text: null,
          children: [
            framed({
              key: `${member.at}-shape`,
              kind: 'vector',
              box: {x: at * COLUMN, y: 80, w: 280, h: member.tall},
              text: null,
              children: [],
            }),
            framed({
              key: `${member.at}-name`,
              kind: 'text',
              box: {x: at * COLUMN, y: 380, w: 280, h: 32},
              text: member.name,
              children: [],
            }),
            framed({
              key: `${member.at}-role`,
              kind: 'text',
              box: {x: at * COLUMN, y: 420, w: 280, h: 24},
              text: member.role,
              children: [],
            }),
          ],
        }),
      )
      const heading = framed({
        key: 'heading',
        kind: 'text',
        box: {x: 0, y: 16, w: 600, h: 48},
        text: 'Meet the creative minds behind our success',
        children: [],
      })
      const root = framed({
        key: 'section',
        kind: 'frame',
        box: {x: 0, y: 0, w: 1200, h: 520},
        text: null,
        children: [heading, ...cards],
      })
      const held = [heading, ...cards, ...cards.flatMap((one) => one.children)]
      return {root, byKey: Object.fromEntries([['section', root], ...held.map((one) => [one.key, one])])}
    }

    const built = (): Tree<DomNode> => {
      const cards = MEMBERS.map((member, at) =>
        element({
          key: member.at,
          tag: 'div',
          box: card(at),
          text: null,
          children: [
            element({
              key: `${member.at}-shape`,
              tag: 'div',
              box: {x: at * COLUMN, y: 80, w: 280, h: member.tall},
              text: null,
              children: [],
            }),
            element({
              key: `${member.at}-name`,
              tag: 'h3',
              box: {x: at * COLUMN, y: 380, w: 280, h: 32},
              text: member.name,
              children: [],
            }),
            element({
              key: `${member.at}-role`,
              tag: 'p',
              box: {x: at * COLUMN, y: 420, w: 280, h: 24},
              text: member.role,
              children: [],
            }),
          ],
        }),
      )
      const heading = element({
        key: 'heading',
        tag: 'h2',
        box: {x: 0, y: 16, w: 600, h: 48},
        text: 'Meet the creative minds behind our success',
        children: [],
      })
      const root = element({
        key: 'section',
        tag: 'section',
        box: {x: 0, y: 0, w: 1200, h: 520},
        text: null,
        children: [heading, ...cards],
      })
      const held = [heading, ...cards, ...cards.flatMap((one) => one.children)]
      return {root, byKey: Object.fromEntries([['section', root], ...held.map((one) => [one.key, one])])}
    }

    const DISCIPLINES = ['Creativity', 'Innovation', 'Strategy', 'Research', 'Craft', 'Systems', 'Clarity', 'Rigour']

    const STATS = [
      {value: '40', label: 'Total Projects Completed'},
      {value: '15', label: 'Years of Experience'},
      {value: '12', label: 'Design Awards'},
      {value: '96', label: 'Client Satisfaction Score'},
      {value: '28', label: 'Countries Served'},
      {value: '64', label: 'Workshops Delivered'},
      {value: '11', label: 'Published Case Studies'},
      {value: '73', label: 'Repeat Engagements'},
    ]

    const unrelated = (): Tree<DomNode> => {
      const PILL = 128

      const disciplines = DISCIPLINES.flatMap((label, at) => [
        element({
          key: `discipline${at}`,
          tag: 'div',
          box: {x: 64 + at * PILL, y: 220, w: 112, h: 44},
          text: null,
          children: [],
        }),
        element({
          key: `discipline${at}-label`,
          tag: 'span',
          box: {x: 72 + at * PILL, y: 230, w: 96, h: 24},
          text: label,
          children: [],
        }),
      ])
      const stats = STATS.flatMap((stat, at) => [
        element({
          key: `stat${at}`,
          tag: 'div',
          box: {x: 40 + at * 380, y: 320, w: 120, h: 140},
          text: stat.value,
          children: [],
        }),
        element({
          key: `stat${at}-label`,
          tag: 'span',
          box: {x: 40 + at * 380, y: 476, w: 240, h: 24},
          text: stat.label,
          children: [],
        }),
      ])
      const lede = element({
        key: 'lede',
        tag: 'h2',
        box: {x: 160, y: 96, w: 880, h: 96},
        text: 'Crafting exceptional, well experienced and technology driven strategies',
        children: [],
      })
      const held = [lede, ...disciplines, ...stats]
      const root = element({
        key: 'about',
        tag: 'main',
        box: {x: 0, y: 0, w: 1200, h: 2400},
        text: null,
        children: held,
      })
      return {root, byKey: Object.fromEntries([['about', root], ...held.map((one) => [one.key, one])])}
    }

    const pairAgainst = (right: Tree<DomNode>) =>
      Effect.gen(function* pair() {
        const composed = yield* composedPairing()
        return yield* runPairing({
          kind: 'fom-dom',
          left: design(),
          right,
          seeds: [],
          previous: null,
          explained: null,
          carried: null,
          pairing: {...composed.pairing, matchers: testMatchers()},
          deadline: {ms: 30_000},
          rules: MEASURED_TOLERANCES,
          dialect: NO_DIALECT,
          band: MEASURED_BAND,
          keep: CANDIDATES_KEPT,
          revision: 'r1',
        })
      })

    const against = await Effect.runPromise(pairAgainst(unrelated()))
    const onItsOwnPage = await Effect.runPromise(pairAgainst(built()))

    expect(
      against.value.edges,
      'the page states none of what this design says and draws none of its shapes, so no pair is worth more than what an arbitrary partner on that page is worth and the whole design is refused rather than seated on whatever happens to be nearest',
    ).toEqual([])
    expect(
      [...new Set(onItsOwnPage.value.edges.map((edge) => edge.left.key))].toSorted(),
      'and the same floor seats every node of the design on the page that was built from it',
    ).toEqual(Object.keys(design().byKey).toSorted())
  })
})

describe('a pair the page nests under another card than the one its own parent settled on', () => {
  it('refuses that pair and keeps every other, and pairs the whole design where the page nests it where its parent sits', async () => {
    const CARD = {w: 400, h: 400}

    const design = (): Tree<FomNode> => {
      const card = (at: string, x: number, named: string) =>
        framed({
          key: at,
          kind: 'frame',
          box: {x, y: 0, ...CARD},
          text: null,
          children: [
            framed({key: `${at}-shape`, kind: 'vector', box: {x, y: 0, w: 400, h: 200}, text: null, children: []}),
            framed({key: `${at}-name`, kind: 'text', box: {x, y: 220, w: 400, h: 40}, text: named, children: []}),
          ],
        })
      const alpha = card('alpha', 0, 'Logan Dang')
      const beta = card('beta', 400, 'Ana Belic')
      const root = framed({
        key: 'section',
        kind: 'frame',
        box: {x: 0, y: 0, w: 800, h: 400},
        text: null,
        children: [alpha, beta],
      })
      const held = [alpha, beta, ...alpha.children, ...beta.children]
      return {root, byKey: Object.fromEntries([['section', root], ...held.map((one) => [one.key, one])])}
    }

    const page = (nested: 'where-its-parent-sits' | 'under-the-other-card'): Tree<DomNode> => {
      const shape = (at: string, x: number) =>
        element({key: `${at}-shape`, tag: 'div', box: {x, y: 0, w: 400, h: 200}, text: null, children: []})
      const name = (at: string, x: number, named: string) =>
        element({key: `${at}-name`, tag: 'p', box: {x, y: 220, w: 400, h: 40}, text: named, children: []})
      const strayed = nested === 'under-the-other-card'
      const alpha = element({
        key: 'alpha',
        tag: 'div',
        box: {x: 0, y: 0, ...CARD},
        text: null,
        children: strayed ? [shape('alpha', 0)] : [shape('alpha', 0), name('alpha', 0, 'Logan Dang')],
      })
      const beta = element({
        key: 'beta',
        tag: 'div',
        box: {x: 400, y: 0, ...CARD},
        text: null,
        children: strayed
          ? [shape('beta', 400), name('beta', 400, 'Ana Belic'), name('alpha', 0, 'Logan Dang')]
          : [shape('beta', 400), name('beta', 400, 'Ana Belic')],
      })
      const root = element({
        key: 'section',
        tag: 'section',
        box: {x: 0, y: 0, w: 800, h: 400},
        text: null,
        children: [alpha, beta],
      })
      const held = [alpha, beta, ...alpha.children, ...beta.children]
      return {root, byKey: Object.fromEntries([['section', root], ...held.map((one) => [one.key, one])])}
    }

    const pairAgainst = (right: Tree<DomNode>) =>
      Effect.gen(function* pair() {
        const composed = yield* composedPairing()
        return yield* runPairing({
          kind: 'fom-dom',
          left: design(),
          right,
          seeds: [],
          previous: null,
          explained: null,
          carried: null,
          pairing: {...composed.pairing, matchers: testMatchers()},
          deadline: {ms: 30_000},
          rules: MEASURED_TOLERANCES,
          dialect: NO_DIALECT,
          band: MEASURED_BAND,
          keep: CANDIDATES_KEPT,
          revision: 'r1',
        })
      })

    const strayed = await Effect.runPromise(pairAgainst(page('under-the-other-card')))
    const settled = await Effect.runPromise(pairAgainst(page('where-its-parent-sits')))
    const seatedIn = (one: typeof strayed) =>
      one.value.edges.map((edge) => `${edge.left.key}->${edge.right.key}:${edge.relation}`).toSorted()
    const strayedSeats = seatedIn(strayed)
    const settledSeats = seatedIn(settled)

    expect(
      settledSeats.filter((seat) => !strayedSeats.includes(seat)),
      'the page draws Logan Dang where the design states it and holds that text inside the other card, so the pair every other reading would take is the one pair the rest of the page contradicts, and it is the only seat the page that nests it correctly holds and this one does not',
    ).toEqual(['alpha-name->alpha-name:equivalent'])
    expect(
      strayedSeats.filter((seat) => !settledSeats.includes(seat)),
      'and refusing it costs no other pair and moves none of them onto another partner: every other seat of the page that nests it correctly stands here unchanged',
    ).toEqual([])
    expect(
      strayed.value.at({kind: 'fom-dom', left: {model: 'fom', key: 'alpha-name'}, right: null})?.state,
      'the design node it refused stands as an orphan rather than being carried back onto the card it is no part of',
    ).toBe('orphan')
    expect(
      settled.value.at({
        kind: 'fom-dom',
        left: {model: 'fom', key: 'alpha-name'},
        right: {model: 'dom', key: 'alpha-name'},
      })?.state,
      'while the same two nodes are matched where the page holds that text in the card its own parent settled on, so the nesting is what the refusal reads and not the text or where it is drawn',
    ).toBe('matched')
  })
})
