import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import type {DomNode, FomNode} from '../../src/model/nodes.js'
import type {Tree} from '../../src/model/tree.js'
import {nearestCandidates} from '../../src/pairing/candidates.js'
import {compositionsFrom, pairingOptions} from '../../src/pairing/composition.js'
import {blendNearness, foldFraming, modalOffset, votedOffset, type Shift} from '../../src/pairing/geometry.js'
import {placeBox, readPlacing, UNPLACED, votedPlacing} from '../../src/overlay/overlay-placing.js'
import {chooseBand, chooseFrame} from '../../src/overlay/overlay-width-machine.js'
import {CANDIDATES_KEPT, runPairing} from '../../src/pairing/pair.js'
import {designStrategies, MODAL_OFFSET, VOTED_OFFSET} from '../../src/pairing/registry.js'
import {chosenScorer} from '../../src/pairing/scorer.js'
import {assignmentSolver} from '../../src/pairing/solver.js'
import {bandStabiliser} from '../../src/pairing/stabiliser.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'
import {blendedParts, readFramings, nameComposition, readChosen} from '../../src/pairing/strategies.js'
import {testMatchers} from '../utils/matchers.js'

describe('the offset a page and a design share', () => {
  it('votes the modal offset, scores the pairing in that frame, and declines when the ballot says nothing', async () => {
    const BANNER = 80

    const APART = 40

    const LEAVES = ['a', 'b', 'c']

    const box = (y: number) => ({x: 0, y, w: 20, h: 10})

    const fom = (key: string, y: number, children: readonly FomNode[]): FomNode => ({
      key,
      fingerprint: null,
      name: key,
      kind: children.length === 0 ? 'text' : 'frame',
      box: box(y),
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

    const dom = (key: string, y: number, children: readonly DomNode[]): DomNode => ({
      key,
      fingerprint: null,
      tag: 'div',
      box: box(y),
      text: null,
      textBoxes: null,
      rendered: null,
      marks: [],
      role: null,
      label: null,
      children,
    })

    const designTree = (): Tree<FomNode> => {
      const leaves = LEAVES.map((key, at) => fom(key, at * APART, []))
      const root = fom('page', 0, leaves)
      return {root, byKey: Object.fromEntries([['page', root], ...leaves.map((leaf) => [leaf.key, leaf])])}
    }

    const pageTree = (offset: number): Tree<DomNode> => {
      const leaves = LEAVES.map((key, at) => dom(`e${key}`, at * APART + offset, []))
      const root = dom('e', offset, leaves)
      return {root, byKey: Object.fromEntries([['e', root], ...leaves.map((leaf) => [leaf.key, leaf])])}
    }

    const pairWith = (input: {readonly stage: string | null; readonly offset: number}) =>
      Effect.gen(function* pair() {
        const strategies = designStrategies()
        const configured = yield* pairingOptions({
          pairing: {
            nearness: [
              ...(input.stage === null ? [] : [{before: input.stage}]),
              {use: 'normalized-gaussian-wasserstein'},
            ],
          },
        })
        const compositions = yield* compositionsFrom({strategies, configured})
        return yield* runPairing({
          kind: 'fom-dom',
          left: designTree(),
          right: pageTree(input.offset),
          seeds: [],
          previous: null,
          explained: null,
          carried: null,
          pairing: {
            matchers: testMatchers(),
            candidates: nearestCandidates,
            scorer: chosenScorer({
              text: compositions.text[0].strategy.use,
              nearness: blendNearness(blendedParts(compositions.nearness)),
              frame: foldFraming(readFramings(compositions.nearness)),
              shown: nameComposition(compositions.nearness),
            }),
            solver: assignmentSolver,
            covers: [],
            stabiliser: bandStabiliser,
          },
          deadline: {ms: 30_000},
          rules: MEASURED_TOLERANCES,
          dialect: NO_DIALECT,
          band: MEASURED_BAND,
          keep: CANDIDATES_KEPT,
          revision: 'r1',
        })
      })

    const paired = (
      edges: readonly {readonly left: {readonly key: string}; readonly right: {readonly key: string}}[],
    ) => edges.map((edge) => `${edge.left.key}->${edge.right.key}`).toSorted()

    const ballot = (deltas: readonly Shift[]) => ({
      deltas,
      voters: deltas.length,
      bin: MEASURED_TOLERANCES.lengthPx,
      from: {x: 0, y: 0},
    })
    const banner: readonly Shift[] = [
      {x: 0, y: BANNER},
      {x: 0, y: BANNER},
      {x: 0, y: BANNER},
      {x: 0, y: 0},
      {x: 0, y: APART},
    ]

    expect(votedOffset(ballot(banner)).took).toBe(true)
    expect(votedOffset(ballot(banner)).shift).toEqual({x: 0, y: BANNER})
    expect(votedOffset(ballot(banner)).voted).toBe(3)

    const flat: readonly Shift[] = [
      {x: 0, y: 0},
      {x: 0, y: APART},
      {x: 0, y: BANNER},
    ]

    expect(votedOffset(ballot(flat))).toEqual({
      shift: {x: 0, y: 0},
      voted: 1,
      against: 1,
      of: 3,
      voters: 3,
      took: false,
      unvoted: 'too-few-votes',
    })
    expect(modalOffset(ballot(flat)).took).toBe(true)
    expect(votedOffset(ballot([])).took).toBe(false)
    expect(votedOffset(ballot([])).unvoted).toBe('no-deltas')
    expect(modalOffset(ballot([])).took).toBe(false)

    const STRAY_APART = 4

    const SETTLED = 97

    const RUNNER_UP = 10

    const PLURALITY = 18

    const MAJORITY = 60

    const scatter = (input: {readonly voted: number; readonly against: number}): readonly Shift[] => [
      ...Array.from({length: input.voted}, () => ({x: 0, y: BANNER})),
      ...Array.from({length: input.against}, () => ({x: 0, y: APART})),
      ...Array.from({length: SETTLED - input.voted - input.against}, (_, at) => ({
        x: (at + 1) * STRAY_APART,
        y: 0,
      })),
    ]

    const plurality = votedOffset(ballot(scatter({voted: PLURALITY, against: RUNNER_UP})))

    expect(plurality.voted, 'the ballot that shipped the x3.48 overlay').toBe(PLURALITY)
    expect(plurality.of).toBe(SETTLED)
    expect(
      plurality.took,
      'a mode outvoted by the rest of the page is not a vote, however many absolute ballots it holds',
    ).toBe(false)
    expect(plurality.unvoted).toBe('outvoted-by-the-rest')
    expect(plurality.shift, 'and the frame stays where the page put it').toEqual({x: 0, y: 0})

    const majority = votedOffset(ballot(scatter({voted: MAJORITY, against: RUNNER_UP})))

    expect(
      majority.took,
      'a majority of the same population still clears, so the bar refuses evidence not everything',
    ).toBe(true)
    expect(majority.unvoted).toBeNull()
    expect(majority.shift).toEqual({x: 0, y: BANNER})

    const standing: readonly Shift[] = [
      {x: 0, y: 0},
      {x: 0, y: 0},
      {x: 0, y: 0},
      {x: 0, y: APART},
    ]
    const stood = votedOffset(ballot(standing))

    expect(stood.shift, 'a vote can clear on the frame the page already had').toEqual({x: 0, y: 0})
    expect(stood.took).toBe(true)
    expect(
      stood.unvoted,
      'and that is a different fact from no vote clearing, though both shifts read as from',
    ).toBeNull()

    const folded = foldFraming([modalOffset, votedOffset])(ballot(flat))

    expect(folded.took, 'a later stage declining does not unsay the shift an earlier one voted').toBe(true)
    expect(folded.shift).toEqual(modalOffset(ballot(flat)).shift)
    expect(folded.unvoted).toBeNull()
    expect(foldFraming([])(ballot(flat)).unvoted, 'and a composition with no framing says so').toBe('no-framing')

    const unshifted = await Effect.runPromise(pairWith({stage: null, offset: BANNER}))
    const shifted = await Effect.runPromise(pairWith({stage: VOTED_OFFSET, offset: BANNER}))
    const flush = await Effect.runPromise(pairWith({stage: VOTED_OFFSET, offset: 0}))

    expect(paired(shifted.value.edges)).toEqual(['a->ea', 'b->eb', 'c->ec', 'page->e'])
    expect(paired(unshifted.value.edges)).not.toEqual(paired(shifted.value.edges))
    expect(paired(flush.value.edges)).toEqual(['a->ea', 'b->eb', 'c->ec', 'page->e'])

    const strategies = designStrategies()
    const kept = await Effect.runPromise(
      Effect.flatMap(pairingOptions({}), (configured) => compositionsFrom({strategies, configured})),
    )
    const voted = await Effect.runPromise(
      Effect.flatMap(
        pairingOptions({
          pairing: {
            nearness: [
              {before: VOTED_OFFSET},
              {blend: 'normalized-gaussian-wasserstein', weight: 0.75},
              {blend: 'intersection-over-union', weight: 0.25},
            ],
          },
        }),
        (configured) => compositionsFrom({strategies, configured}),
      ),
    )

    expect(readChosen(kept)).toEqual({
      nearness: `${MODAL_OFFSET}>normalized-gaussian-wasserstein`,
      assignment: 'jonker-volgenant>minimum-weight-edge-cover',
      text: 'levels',
      structure: 'flat-assignment',
      naming: 'carried-spine',
    })
    expect(readChosen(voted).nearness).toBe(
      `${VOTED_OFFSET}>0.75*normalized-gaussian-wasserstein+0.25*intersection-over-union`,
    )

    expect(
      readChosen(kept).text,
      'the string the run records names the strategy the composition holds, not a constant beside it',
    ).toBe(kept.text[0].strategy.name)
    expect(
      kept.text[0].strategy.use,
      'and that strategy is the reader the scorer is built from, so the row cannot name one and score another',
    ).toBe(strategies.byDefault('text').use)

    const refused = (pairing: unknown) =>
      Effect.runPromise(
        Effect.flip(
          Effect.flatMap(pairingOptions({pairing}), (configured) => compositionsFrom({strategies, configured})),
        ),
      )
    const unknown = await refused({nearness: [{before: 'no-such-stage'}]})
    const blended = await refused({assignment: [{blend: 'greedy-nearest-first', weight: 1}]})
    const unnamed = await refused({text: [{use: 'shouting'}]})
    const shapeless = await refused({nearness: [{before: 'voted-centre-offset', weight: 2}]})

    expect(unknown.message).toContain('no stage named no-such-stage is registered')
    expect(blended.message).toContain('this slot takes one strategy')
    expect(unnamed.message).toContain('no strategy named shouting is registered')
    expect(shapeless.message).toContain('the nearness composition was refused')
  })
})

describe('the registration a design and a page at another width share', () => {
  it('votes a scale beside the offset, declines when the pairs disagree, and reads the band and frame the width falls in', () => {
    const FRAME = 1440

    const WINDOW = 1279

    const SHRUNK = WINDOW / FRAME

    const design = (x: number, y: number, w: number, h: number) => ({x, y, w, h})

    const rendered = (box: {x: number; y: number; w: number; h: number}) => ({
      x: box.x * SHRUNK,
      y: box.y * SHRUNK,
      w: box.w * SHRUNK,
      h: box.h * SHRUNK,
    })

    const frame = design(0, 0, FRAME, 900)
    const starter = design(80, 200, 400, 300)
    const middle = design(520, 200, 400, 300)
    const last = design(960, 200, 400, 300)
    const cards = [starter, middle, last]
    const from = readPlacing({left: frame, right: rendered(frame)})

    expect(from).not.toBeNull()
    expect(from?.scale).toBeCloseTo(SHRUNK, 5)

    const fluid = votedPlacing({
      pairs: cards.map((card) => ({left: card, right: rendered(card)})),
      bin: 4,
      from: from ?? UNPLACED,
    })

    expect(fluid.sizing.took).toBe(true)
    expect(fluid.sizing.voted).toBe(3)
    expect(fluid.shift.took).toBe(true)
    expect(fluid.placing.scale).toBeCloseTo(SHRUNK, 5)
    expect(placeBox(starter, fluid.placing).x).toBeCloseTo(rendered(starter).x, 4)
    expect(placeBox(starter, fluid.placing).w).toBeCloseTo(rendered(starter).w, 4)

    const scattered = votedPlacing({
      pairs: [
        {left: starter, right: design(10, 10, 100, 300)},
        {left: middle, right: design(900, 700, 220, 300)},
      ],
      bin: 4,
      from: from ?? UNPLACED,
    })

    expect(scattered.sizing.took, 'two pairs never clear the three a vote needs').toBe(false)
    expect(scattered.sizing.unvoted).toBe('too-few-votes')
    expect(scattered.placing, 'so the design rests on the element that anchors it').toEqual(from)

    const band = (width: number, to: number) => ({width, from: width, to, fromEdge: 'range', toEdge: 'range'}) as const

    const wide = band(1422, 1445)
    const narrow = band(760, 1024)
    const bands = [wide, narrow]

    expect(chooseBand({bands, width: WINDOW})).toEqual({at: 1422, band: wide, covers: false})
    expect(chooseBand({bands, width: 900})).toEqual({at: 900, band: narrow, covers: true})
    expect(chooseBand({bands: [], width: WINDOW})).toBeNull()

    const framed = (node: string, width: number) => ({design: {file: 'f', node}, width})
    const wideFrame = framed('wide', FRAME)
    const narrowFrame = framed('narrow', 768)
    const frames = [wideFrame, narrowFrame]

    expect(chooseFrame({frames, width: WINDOW})).toEqual({design: narrowFrame.design, width: 768, governs: true})
    expect(chooseFrame({frames, width: 1600})).toEqual({design: wideFrame.design, width: FRAME, governs: true})
    expect(chooseFrame({frames, width: 500})).toEqual({design: narrowFrame.design, width: 768, governs: false})
    expect(chooseFrame({frames: [framed('only', FRAME)], width: WINDOW}).governs).toBe(true)
    expect(chooseFrame({frames: [], width: WINDOW})).toEqual({design: null, width: null, governs: false})
  })
})
