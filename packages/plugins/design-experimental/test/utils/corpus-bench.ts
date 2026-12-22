import {Effect} from 'effect'
import {corpusBench} from './bench/bench.js'
import {nearestCandidates} from '../../src/pairing/candidates.js'
import {KEPT_FRAMING, KEPT_NEARNESS, measureNearness, measureOverlap} from '../../src/pairing/geometry.js'
import {CANDIDATES_KEPT} from '../../src/pairing/pair.js'
import {textScorer} from '../../src/pairing/scorer.js'
import {address, readPlaced, type Sided} from '../../src/pairing/sides.js'
import {assignmentSolver} from '../../src/pairing/solver.js'
import {bandStabiliser} from '../../src/pairing/stabiliser.js'
import type {TextStrategy} from '../../src/pairing/text.js'
import {MEASURED_TOLERANCES} from '../../src/pairing/tolerances.js'
import {fitTermsWith, TERM_NAMES, type FittedText} from '../../src/pairing/weights.js'
import type {Edit, LabelledPage, PageScore} from './bench/service.js'
import type {Candidacy} from '../../src/services/candidates.js'
import {loadCorpus} from './corpus/corpus.js'
import {measureDependence, type Dependence, type Sample} from './dependence.js'
import {testMatchers} from './matchers.js'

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

const pairingWith = (strategy: TextStrategy) => ({
  matchers: testMatchers(),
  candidates: nearestCandidates,
  scorer: textScorer(strategy),
  solver: assignmentSolver,
  covers: [],
  stabiliser: bandStabiliser,
})

export const readOldRate = (placed: PageScore['placed']): number => {
  const labelled = placed.matched + placed.missed + placed.error
  return labelled === 0 ? 0 : placed.matched / labelled
}

const readEdits = (page: LabelledPage): readonly Edit[] => {
  const linked = new Set(page.gold.map((link) => link.left.key))
  const sided = readPlaced(page.left).filter((one) => linked.has(one.ref.key))
  const named = sided
    .filter((one) => one.placement.family === 'text')
    .toSorted((one, other) => other.placement.name.length - one.placement.name.length)
    .at(0)
  const deepest = sided
    .filter((one) => one.ref.key !== page.left.root.key)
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
  readonly seatsAcrossFamilies: number
  readonly goldDroppedWithinAFamily: number
  readonly dropped: number
  readonly fitted: FittedText
  readonly dependence: Dependence
}

type Ablated = {
  readonly strategy: TextStrategy
  readonly measured: readonly Measured[]
}

const readFamilySeats = (input: {
  readonly left: readonly Sided[]
  readonly rightByAddress: ReadonlyMap<string, Sided>
  readonly candidacy: Candidacy
}): number =>
  input.left.reduce(
    (across, one) =>
      across +
      input.candidacy.of(one.ref).filter((ref) => {
        const other = input.rightByAddress.get(address(ref))
        return other !== undefined && other.placement.family !== one.placement.family
      }).length,
    0,
  )

const readDroppedWithinAFamily = (input: {
  readonly page: LabelledPage
  readonly leftByKey: ReadonlyMap<string, Sided>
  readonly rightByAddress: ReadonlyMap<string, Sided>
  readonly reachable: ReadonlySet<string>
}): number =>
  input.page.gold.filter((link) => {
    if (input.reachable.has(`${link.left.key}|${link.right.key}`)) return false
    const one = input.leftByKey.get(link.left.key)
    const other = input.rightByAddress.get(address(link.right))
    return one !== undefined && other !== undefined && one.placement.family === other.placement.family
  }).length

const readSamples = (input: {
  readonly page: LabelledPage
  readonly left: readonly Sided[]
  readonly right: readonly Sided[]
  readonly candidacy: Candidacy
  readonly fitted: FittedText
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

export const measurePage = async (input: {
  readonly page: LabelledPage
  readonly strategy: TextStrategy
}): Promise<Measured> => {
  const {page, strategy} = input
  const left = readPlaced(page.left)
  const right = readPlaced(page.right)
  const rightByAddress = new Map(right.map((sided) => [address(sided.ref), sided]))
  const leftByKey = new Map(left.map((sided) => [sided.ref.key, sided]))
  const candidacy = await Effect.runPromise(
    nearestCandidates({left: page.left, right: page.right, keep: CANDIDATES_KEPT}),
  )
  const reachable = new Set(left.flatMap((one) => candidacy.of(one.ref).map((ref) => `${one.ref.key}|${ref.key}`)))
  const held = page.gold.filter((link) => reachable.has(`${link.left.key}|${link.right.key}`)).length
  const report = await Effect.runPromise(
    corpusBench.run({
      corpus: {fit: [], held: [page]},
      pairing: pairingWith(strategy),
      edits: readEdits(page),
    }),
  )
  const [score] = report.perPage
  if (score === undefined) throw new Error(`the bench scored no page for ${page.page}`)
  const fitted = fitTermsWith({
    left,
    right,
    candidacy,
    rules: MEASURED_TOLERANCES,
    strategy,
    nearness: KEPT_NEARNESS,
    frame: KEPT_FRAMING,
  })
  return {
    score,
    recall: held / page.gold.length,
    seatsAcrossFamilies: readFamilySeats({left, rightByAddress, candidacy}),
    goldDroppedWithinAFamily: readDroppedWithinAFamily({page, leftByKey, rightByAddress, reachable}),
    dropped: candidacy.dropped,
    fitted,
    dependence: measureDependence(readSamples({page, left, right, candidacy, fitted})),
  }
}

export const measureCorpus = async (strategy: TextStrategy): Promise<readonly Measured[]> => {
  const pages = await loadCorpus()
  return Promise.all(pages.map((page) => measurePage({page, strategy})))
}

const PLACES = 3

const WEIGHT_PLACES = 2

const BIT_PLACES = 3

const signed = (value: number) => (value >= 0 ? `+${value.toFixed(PLACES)}` : value.toFixed(PLACES))

const readTotals = (measured: readonly Measured[]) =>
  measured.reduce(
    (sum, one) => ({
      matched: sum.matched + one.score.placed.matched,
      missed: sum.missed + one.score.placed.missed,
      error: sum.error + one.score.placed.error,
      spurious: sum.spurious + one.score.placed.spurious,
      flips: sum.flips + one.score.flips,
    }),
    {matched: 0, missed: 0, error: 0, spurious: 0, flips: 0},
  )

const ABLATION_HEADING = '## Does text help or hurt: five configurations of the text term'

const ablationPreface = (): readonly string[] => [
  ABLATION_HEADING,
  '',
  'Written by the same test, one configuration per case, each appending its own block. `dice` is the bigram dice',
  'the matcher shipped with, fed straight into the assignment cost. `none` takes the text term out of the cost and',
  "leaves `label`, which reads the design layer name against the DOM node's text, so content still reaches the",
  "cost through that channel. `levels` is Winkler 1989's three levels, agree / disagree / missing: agreement is",
  'exact equality of the normalised strings, both weights are measured the way every other weight here is, and the',
  'missing level sits where those two weights put zero, so a pair with text on one side only is evidence about',
  'nothing. `frequency` weights an agreement by how rare the agreeing string is in this design file and this page',
  "(Winkler 1989 eqs 3.1a/3.1b), divided by the page's typical weight so no single rare string can carry a pair.",
  '`blind` drops text and label both, which is the GVT and GUIPilot design: no content in the assignment cost at',
  'all.',
  '',
  '`levels` is the one the matcher keeps, and it had to be repaired before it could be. All three readers that',
  'score content place the same: net 2033 against 2029 for `blind`, one page won and none lost. Settling each',
  'page undeviated, where every departure reported is a false one, `blind` reports 24 of them and `dice`,',
  '`frequency` and a repaired `levels` 18 each, adding none anywhere. The six they remove are a transposition on',
  '`tag2-figma4-3-div`: two spans 16px apart, `John Carter` over `Account settings`, whose design nodes say those',
  'two strings exactly and which geometry alone pairs crosswise, reporting each span against the other one and',
  'four colour escapes behind them.',
  '',
  'What separates the three is a deviated page rather than an undeviated one. `dice` and `frequency` multiply a',
  'bigram overlap into the cost, so rewriting the copy of a node makes that node stop matching its own design',
  'layer while a sibling still carrying part of the old copy starts matching it: the layer migrates to the',
  'sibling and the rewrite goes unreported at the node that was rewritten. The thesis retext channel shows it as',
  'a departure arriving at a sibling. `levels` cannot do that, because an agreement level is a level and not a',
  'similarity: a rewritten string disagrees with every candidate equally and so pulls nothing.',
  '',
  'The repair is that an unread pair now says nothing. `levels` used to answer `missingLevel` for a pair with',
  'text on one side only, which is a weight position returned as if it were an observation; because most',
  'candidate pairs on these pages have an unread side, that constant reached both the best candidate and the',
  'random draw and the fitted weight collapsed to 0.17 against a geometry weight of 5.33, so the level the model',
  'measured at 3.57 and -4.55 was computed and then thrown away. Scoring an unread pair at nothing lifts the',
  'fitted weight to 5.20 and the signal reaches the cost. The four losers stay selectable, `KEPT_TEXT` names the',
  'winner, and the per-page rows below are why.',
  '',
  '`agreeGivenMatch` is the share of text-bearing design nodes that have an exactly agreeing candidate,',
  '`agreeByChance` the same share over random text-bearing pairs from the page, and `onAgreement` /',
  '`onDisagreement` are their log ratios, the weight the model gives each level. `missingLevel` is where a pair',
  'with text on one side only would sit between those two weights, which is where it sat when it was answered as',
  'an observation; the reader now scores such a pair at nothing instead. `typicalWeight` is the mean log frequency weight',
  'over random text-bearing pairs, the divisor that keeps a rare string in scale. `weight: text` and',
  '`weight: label` are what those two terms measured on that page under that configuration, so a block of zeroes',
  'is a channel the cost cannot hear and the numbers beside it are what the channel was worth when it could.',
  '',
]

const CONSTANT_NAMES = [
  'agreeGivenMatch',
  'agreeByChance',
  'onAgreement',
  'onDisagreement',
  'missingLevel',
  'typicalWeight',
] as const

const readConstants = (measured: readonly Measured[]): readonly string[] =>
  measured.flatMap((one) => {
    const constants = one.fitted.reading.measured
    if (constants.size === 0) return []
    const cells = [
      one.score.page,
      ...CONSTANT_NAMES.map((name) => {
        const value = constants.get(name)
        return value === undefined ? '' : value.toFixed(PLACES)
      }),
    ]
    return [`| ${cells.join(' | ')} |`]
  })

export const formatAblated = (run: Ablated): string => {
  const rows = run.measured.map((one) => {
    const {placed} = one.score
    const cells = [
      one.score.page,
      placed.matched,
      placed.missed,
      placed.error,
      placed.spurious,
      readOldRate(placed).toFixed(PLACES),
      one.score.flips,
      one.fitted.weights.text.toFixed(WEIGHT_PLACES),
      one.fitted.weights.label.toFixed(WEIGHT_PLACES),
    ]
    return `| ${cells.join(' | ')} |`
  })
  const sum = readTotals(run.measured)
  const totals = [
    '**all nine**',
    sum.matched,
    sum.missed,
    sum.error,
    sum.spurious,
    readOldRate(sum).toFixed(PLACES),
    sum.flips,
    '',
    '',
  ]
  const constants = readConstants(run.measured)
  const measured =
    constants.length === 0
      ? []
      : [
          `| page | ${CONSTANT_NAMES.join(' | ')} |`,
          `|---|${CONSTANT_NAMES.map(() => '---|').join('')}`,
          ...constants,
          '',
        ]
  return [
    `### text: \`${run.strategy}\``,
    '',
    '| page | matched | missed | error | spurious | old | flips | weight: text | weight: label |',
    '|---|---|---|---|---|---|---|---|---|',
    ...rows,
    `| ${totals.join(' | ')} |`,
    '',
    ...measured,
  ].join('\n')
}

export const formatCorpusResult = (measured: readonly Measured[]): string => {
  const totals = readTotals(measured)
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
    ...ablationPreface(),
  ].join('\n')
}
