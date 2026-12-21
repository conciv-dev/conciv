import {readFileSync} from 'node:fs'
import {parseArgs} from 'node:util'
import * as NodeRuntime from '@effect/platform-node/NodeRuntime'
import {evlogLoggerLayer} from '@internal/log'
import {startLogger} from '@internal/log/server'
import {Effect} from 'effect'
import {z} from 'zod'
import {designErrors, type DesignError} from '../src/errors/errors.js'
import {nearestCandidates} from '../src/pairing/candidates.js'
import {compositionsFrom, pairingOptions} from '../src/pairing/composition.js'
import {blendNearness, foldFraming} from '../src/pairing/geometry.js'
import {kindMatchers} from '../src/pairing/pair.js'
import {designStrategies, GUMTREE} from '../src/pairing/registry.js'
import {chosenScorer} from '../src/pairing/scorer.js'
import {bandStabiliser} from '../src/pairing/stabiliser.js'
import {
  blendedParts,
  nameComposition,
  readChosen,
  readCovers,
  readFramings,
  type Compositions,
  type Slot,
  type Strategies,
} from '../src/pairing/strategies.js'
import type {Pairing} from '../src/services/pair.js'
import type {Solver} from '../src/services/solver.js'
import {corpusBench} from '../test/utils/bench/bench.js'
import type {Contest, Corpus, Edit, Placed, Report} from '../test/utils/bench/service.js'
import {loadCorpus} from '../test/utils/corpus/corpus.js'

const USAGE = [
  'usage: pnpm run bench <contest.json>',
  '',
  'The file names the two pairing configurations to run over the corpus:',
  '',
  '  {"base": {"structure": [{"use": "flat-assignment"}]},',
  '   "challenger": {"structure": [{"use": "gumtree"}]}}',
  '',
  'Each side takes the pairing block a conciv config would set under this plugin, and a side the',
  'file leaves out runs the registered defaults.',
].join('\n')

const SideSchema = z.unknown().optional()

const ContestFileSchema = z.strictObject({base: SideSchema, challenger: SideSchema})

type ContestFile = z.infer<typeof ContestFileSchema>

const readContestFile = (file: string): ContestFile => ContestFileSchema.parse(JSON.parse(readFileSync(file, 'utf8')))

const NO_EDITS: readonly Edit[] = []

const readSolver = (composed: Compositions['assignment']): Effect.Effect<Solver, DesignError> => {
  const [part] = blendedParts(composed)
  return part === undefined
    ? Effect.fail(designErrors.COMPOSITION_REFUSED({slot: 'assignment', detail: 'the slot holds no strategy'}))
    : Effect.succeed(part.use)
}

const pairingFrom = (input: {
  readonly compositions: Compositions
  readonly strategies: Strategies
}): Effect.Effect<Pairing, DesignError> =>
  Effect.gen(function* wire() {
    const {compositions, strategies} = input
    const tree = strategies.named('structure', GUMTREE)
    return {
      matchers: kindMatchers({
        structure: {named: compositions.structure[0].strategy.name, use: compositions.structure[0].strategy.use},
        tree: tree === null ? null : {named: tree.name, use: tree.use},
        naming: {named: compositions.naming[0].strategy.name, use: compositions.naming[0].strategy.use},
      }),
      candidates: nearestCandidates,
      scorer: chosenScorer({
        text: compositions.text[0].strategy.use,
        nearness: blendNearness(blendedParts(compositions.nearness)),
        frame: foldFraming(readFramings(compositions.nearness)),
        shown: nameComposition(compositions.nearness),
      }),
      solver: yield* readSolver(compositions.assignment),
      covers: readCovers(compositions.assignment),
      stabiliser: bandStabiliser,
    }
  })

type Side = {
  readonly named: Readonly<Record<Slot, string>>
  readonly report: Report
}

const measureSide = (input: {
  readonly configured: unknown
  readonly corpus: Corpus
  readonly strategies: Strategies
}): Effect.Effect<Side, DesignError> =>
  Effect.gen(function* measure() {
    const configured = yield* pairingOptions({pairing: input.configured})
    const compositions = yield* compositionsFrom({strategies: input.strategies, configured})
    const pairing = yield* pairingFrom({compositions, strategies: input.strategies})
    const report = yield* corpusBench.run({corpus: input.corpus, pairing, edits: NO_EDITS})
    return {named: readChosen(compositions), report}
  })

const SLOT_WIDTH = 12

const PAGE_WIDTH = 22

const CELL_WIDTH = 9

const net = (placed: Placed): number => placed.matched - placed.error

const cell = (value: number): string => String(value).padStart(CELL_WIDTH)

const placedCells = (placed: Placed): string =>
  [placed.matched, placed.missed, placed.error, placed.spurious, net(placed)].map(cell).join('')

const PLACED_HEADING = ['matched', 'missed', 'error', 'spurious', 'net']
  .map((name) => name.padStart(CELL_WIDTH))
  .join('')

const describeSide = (input: {readonly side: Side; readonly name: string}): readonly string[] => {
  const {placed, flips, filled} = input.side.report
  return [
    `${input.name}:`,
    ...Object.entries(input.side.named).map(([slot, named]) => `  ${slot.padEnd(SLOT_WIDTH)}${named}`),
    `  ${'placed'.padEnd(SLOT_WIDTH)}matched ${placed.matched}, missed ${placed.missed}, error ${placed.error}, spurious ${placed.spurious}, net ${net(placed)}`,
    `  ${'flips'.padEnd(SLOT_WIDTH)}${flips}, over ${NO_EDITS.length} edits`,
    `  ${'filled'.padEnd(SLOT_WIDTH)}readings ${filled.readings.length}, beyond provisional ${filled.beyondProvisional}, design unstated ${filled.designUnstated}, page unstated ${filled.pageUnstated}`,
    '',
  ]
}

const moved = (paired: Contest['pages'][number]): boolean =>
  paired.base.matched !== paired.challenger.matched ||
  paired.base.missed !== paired.challenger.missed ||
  paired.base.error !== paired.challenger.error ||
  paired.base.spurious !== paired.challenger.spurious

const verdict = (paired: Contest['pages'][number]): string => {
  const delta = net(paired.challenger) - net(paired.base)
  return delta > 0 ? 'won' : delta < 0 ? 'lost' : 'tied'
}

const describePages = (contest: Contest): readonly string[] => {
  const differed = contest.pages.filter(moved)
  if (differed.length === 0) return ['  every page placed the same nodes under both configurations']
  return [
    `  ${'page'.padEnd(PAGE_WIDTH)}${'side'.padEnd(SLOT_WIDTH)}${PLACED_HEADING}`,
    ...differed.flatMap((paired) => [
      `  ${paired.page.padEnd(PAGE_WIDTH)}${'base'.padEnd(SLOT_WIDTH)}${placedCells(paired.base)}`,
      `  ${''.padEnd(PAGE_WIDTH)}${'challenger'.padEnd(SLOT_WIDTH)}${placedCells(paired.challenger)}  ${verdict(paired)}`,
    ]),
  ]
}

const describeContest = (contest: Contest): readonly string[] => [
  `contest: won ${contest.won}, lost ${contest.lost}, tied ${contest.tied}, over ${contest.pages.length} pages`,
  '  a page is won when the challenger places a higher net, which is matched minus error',
  '',
  ...describePages(contest),
]

const describeCorpus = (input: {readonly corpus: Corpus; readonly fitted: Report['fitted']}): readonly string[] => [
  `corpus: ${input.corpus.fit.length + input.corpus.held.length} pages, fitted on ${input.fitted.length === 0 ? 'none of them' : input.fitted.join(', ')}`,
  '',
]

const runContest = (named: ContestFile): Effect.Effect<readonly string[], DesignError> =>
  Effect.gen(function* contest() {
    const strategies = designStrategies()
    const pages = yield* Effect.promise(() => loadCorpus())
    const corpus: Corpus = {fit: [], held: pages}
    const base = yield* measureSide({configured: named.base, corpus, strategies})
    const challenger = yield* measureSide({configured: named.challenger, corpus, strategies})
    const contested = yield* corpusBench.compare({base: base.report, challenger: challenger.report})
    return [
      ...describeCorpus({corpus, fitted: base.report.fitted}),
      ...describeSide({side: base, name: 'base'}),
      ...describeSide({side: challenger, name: 'challenger'}),
      ...describeContest(contested),
    ]
  })

const [file] = parseArgs({allowPositionals: true, options: {}}).positionals

if (file === undefined) {
  process.exitCode = 1
  console.error(USAGE)
} else {
  startLogger('off', {redact: false})
  NodeRuntime.runMain(
    runContest(readContestFile(file)).pipe(
      Effect.flatMap((lines) => Effect.sync(() => console.log(lines.join('\n')))),
      Effect.provide(evlogLoggerLayer()),
    ),
  )
}
