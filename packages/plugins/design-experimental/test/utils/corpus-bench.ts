import {Effect} from 'effect'
import {corpusBench} from '../../src/bench/bench.js'
import {nearestCandidates} from '../../src/pairing/candidates.js'
import {measureNearness, measureOverlap} from '../../src/pairing/geometry.js'
import {CANDIDATES_KEPT} from '../../src/pairing/pair.js'
import {measuredScorer} from '../../src/pairing/scorer.js'
import {address, readSide, type Sided} from '../../src/pairing/sides.js'
import {assignmentSolver} from '../../src/pairing/solver.js'
import {bandStabiliser} from '../../src/pairing/stabiliser.js'
import {MEASURED_TOLERANCES} from '../../src/pairing/tolerances.js'
import {fitTerms, TERM_NAMES, type Fitted} from '../../src/pairing/weights.js'
import type {Edit, LabelledPage, PageScore} from '../../src/services/bench.js'
import type {Candidacy} from '../../src/services/candidates.js'
import {loadCorpus} from './corpus.js'
import {measureDependence, type Dependence, type Sample} from './dependence.js'

export const REFERENCE_RATE: Readonly<Record<string, number>> = {
  'chal1-figma': 0.962,
  'chal1-figma-div': 0.877,
  'chal1-figma2': 0.99,
  'chal1-figma3': 0.946,
  'chal1-figma4': 0.97,
  'tag2-figma4-3': 0.994,
  'tag2-figma4-3-div': 0.9,
  'tag2-figma5-2': 0.997,
  'tag2-figma5-2-div': 0.875,
}

const PAIRING = {
  candidates: nearestCandidates,
  scorer: measuredScorer,
  solver: assignmentSolver,
  stabiliser: bandStabiliser,
}

export const readOldRate = (placed: PageScore['placed']): number => {
  const labelled = placed.matched + placed.missed + placed.error
  return labelled === 0 ? 0 : placed.matched / labelled
}

const readEdits = (page: LabelledPage): readonly Edit[] => {
  const linked = new Set(page.gold.map((link) => link.left.key))
  const sided = readSide(page.left).filter((one) => linked.has(one.ref.key))
  const named = sided
    .filter((one) => one.placement.family === 'text')
    .toSorted((one, other) => other.placement.name.length - one.placement.name.length)
    .at(0)
  const deepest = sided
    .filter((one) => one.ref.key !== page.left.root.hash)
    .toSorted((one, other) => other.extent - one.extent)
    .at(0)
  const rename: readonly Edit[] =
    named === undefined ? [] : [{does: 'rename', side: 'left', target: named.ref, to: 'Renamed Node'}]
  const wrap: readonly Edit[] = deepest === undefined ? [] : [{does: 'wrap', side: 'left', target: deepest.ref}]
  return [...rename, ...wrap]
}

export type Measured = {
  readonly score: PageScore
  readonly recall: number
  readonly dropped: number
  readonly fitted: Fitted
  readonly dependence: Dependence
}

const readSamples = (input: {
  readonly page: LabelledPage
  readonly left: readonly Sided[]
  readonly right: readonly Sided[]
  readonly candidacy: Candidacy
  readonly fitted: Fitted
}): readonly Sample[] => {
  const rightByAddress = new Map(input.right.map((sided) => [address(sided.ref), sided]))
  const gold = new Set(input.page.gold.map((link) => `${link.left.key}|${link.right.key}`))
  return input.left.flatMap((one) =>
    input.candidacy.of(one.ref).flatMap((ref) => {
      const other = rightByAddress.get(address(ref))
      if (other === undefined) return []
      const boxes = {left: one.placement.box, right: other.placement.box}
      return [
        {
          one: measureNearness({...boxes, shift: input.fitted.shift, scale: input.fitted.scale}),
          other: measureOverlap(boxes.left, boxes.right),
          truth: gold.has(`${one.ref.key}|${other.ref.key}`),
        },
      ]
    }),
  )
}

export const measureCorpus = async (): Promise<readonly Measured[]> => {
  const pages = await loadCorpus()
  return Promise.all(
    pages.map(async (page): Promise<Measured> => {
      const left = readSide(page.left)
      const candidacy = await Effect.runPromise(
        nearestCandidates({left: page.left, right: page.right, keep: CANDIDATES_KEPT}),
      )
      const reachable = new Set(left.flatMap((one) => candidacy.of(one.ref).map((ref) => `${one.ref.key}|${ref.key}`)))
      const held = page.gold.filter((link) => reachable.has(`${link.left.key}|${link.right.key}`)).length
      const report = await Effect.runPromise(
        corpusBench.run({corpus: {fit: [], judge: [page]}, pairing: PAIRING, edits: readEdits(page)}),
      )
      const [score] = report.perPage
      if (score === undefined) throw new Error(`the bench scored no page for ${page.page}`)
      const right = readSide(page.right)
      const fitted = fitTerms({left, right, candidacy, rules: MEASURED_TOLERANCES})
      return {
        score,
        recall: held / page.gold.length,
        dropped: candidacy.dropped,
        fitted,
        dependence: measureDependence(readSamples({page, left, right, candidacy, fitted})),
      }
    }),
  )
}

const PLACES = 3

const WEIGHT_PLACES = 2

const BIT_PLACES = 3

const signed = (value: number) => (value >= 0 ? `+${value.toFixed(PLACES)}` : value.toFixed(PLACES))

export const formatCorpusResult = (measured: readonly Measured[]): string => {
  const totals = measured.reduce(
    (sum, one) => ({
      matched: sum.matched + one.score.placed.matched,
      missed: sum.missed + one.score.placed.missed,
      error: sum.error + one.score.placed.error,
      spurious: sum.spurious + one.score.placed.spurious,
      flips: sum.flips + one.score.flips,
    }),
    {matched: 0, missed: 0, error: 0, spurious: 0, flips: 0},
  )
  const rows = measured.map((one) => {
    const {placed} = one.score
    const old = readOldRate(placed)
    const reference = REFERENCE_RATE[one.score.page] ?? 0
    const cells = [
      one.score.page,
      placed.matched,
      placed.missed,
      placed.error,
      placed.spurious,
      old.toFixed(PLACES),
      reference.toFixed(PLACES),
      signed(old - reference),
      one.score.flips,
      one.recall.toFixed(PLACES),
    ]
    return `| ${cells.join(' | ')} |`
  })
  const weights = measured.map((one) => {
    const cells = [
      one.score.page,
      ...TERM_NAMES.map((name) => one.fitted.weights[name].toFixed(WEIGHT_PLACES)),
      `${one.fitted.shift.x.toFixed(1)}, ${one.fitted.shift.y.toFixed(1)}`,
      one.fitted.scale.toFixed(0),
      one.dropped,
    ]
    return `| ${cells.join(' | ')} |`
  })
  const dependence = measured.map((one) => {
    const {pairs, correlation, shared, truthOne, truthOther, gainOne, gainOther} = one.dependence
    const {disjoint, gainWhereMeeting, floor} = one.dependence
    const cells = [
      one.score.page,
      pairs,
      correlation.toFixed(BIT_PLACES),
      ...[shared, truthOne, truthOther, gainOne, gainOther].map((bits) => bits.toFixed(BIT_PLACES)),
      disjoint.toFixed(BIT_PLACES),
      gainWhereMeeting.toFixed(BIT_PLACES),
      floor.toFixed(BIT_PLACES),
    ]
    return `| ${cells.join(' | ')} |`
  })
  return [
    '# The first real matcher, measured on this corpus',
    '',
    'Written by `test/it/corpus-bench.it.test.ts`; rerun that file to regenerate it.',
    '',
    '`matched` is a gold link the mapping produced, `missed` a gold-bearing node it left unpaired, `error` a',
    'gold-bearing node it paired to the wrong partner, and `spurious` a node with no gold label at all that it',
    'paired anyway. `old` is `matched / (matched + missed + error)`, the reference rate computed the way the',
    'reference computed it, and `ref` is what `pair.mjs` scored. `recall` is the share of gold links whose true',
    'partner survived candidate generation, so it is the ceiling the scorer could reach on that page. `flips` is',
    'the number of pairs that moved when one name was rewritten and one node was given a new parent.',
    '',
    '| page | matched | missed | error | spurious | old | ref | delta | flips | recall |',
    '|---|---|---|---|---|---|---|---|---|---|',
    ...rows,
    `| **all nine** | ${totals.matched} | ${totals.missed} | ${totals.error} | ${totals.spurious} | ${readOldRate(totals).toFixed(PLACES)} | | | ${totals.flips} | |`,
    '',
    '## The weights the pages measured',
    '',
    "Each weight is the log of what the term reaches on a node's best candidate over what it reaches on a random",
    'pair drawn from the same page, so a zero means the term said nothing a coin could not. `shift` is the modal',
    'centre delta subtracted before geometry, `scale` the Gaussian width geometry is read against, and `dropped`',
    'the candidate pairs that candidate generation discarded.',
    '',
    `| page | ${TERM_NAMES.join(' | ')} | shift | scale | dropped |`,
    `|---|${TERM_NAMES.map(() => '---|').join('')}---|---|---|`,
    ...weights,
    '',
    '## Why `nearness` and `overlap` are one term',
    '',
    'Summing log-likelihood ratios assumes the terms are conditionally independent given the match, and Winkler',
    '2006 lists a violation of that assumption as the first practical failure of the model. These two read the same',
    'two boxes, so the assumption was measured rather than taken, and the measurement below is why they now enter',
    'the sum once, as the mean of the two readings under the name `geometry`. `r` is the correlation between them over',
    'the candidate pairs the page generated. `shared` is the mutual information between them, and `truth` what each',
    'carries about the gold link, both over eight equal-frequency bins and in bits. `gain` is what each still',
    'carries about the gold link once the other is known, so a near-zero gain is a term the sum is counting twice.',
    '`disjoint` is the share of candidate pairs whose boxes do not meet at all, where `overlap` is pinned at zero',
    'and can say nothing; the last column is the gain of `overlap` over `nearness` on the remaining pairs alone, so',
    'a term that only earns its place where the boxes meet would show it there and nowhere else.',
    '`floor` is the same gain measured against a shuffled truth, averaged over five shuffles: the bias a plug-in',
    'estimate over finite bins shows when there is nothing to find. A gain at its floor is a gain of nothing.',
    '',
    '| page | pairs | r | shared | truth: nearness | truth: overlap | gain: nearness | gain: overlap | disjoint | gain: overlap, meeting only | floor |',
    '|---|---|---|---|---|---|---|---|---|---|---|',
    ...dependence,
    '',
  ].join('\n')
}
