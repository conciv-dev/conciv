import {Effect} from 'effect'
import {nearestCandidates} from '../src/pairing/candidates.js'
import {coverResidue} from '../src/pairing/cover.js'
import {CANDIDATES_KEPT, runPairing} from '../src/pairing/pair.js'
import {measuredScorer} from '../src/pairing/scorer.js'
import {address, readPlaced} from '../src/pairing/sides.js'
import {NOTHING_SETTLED} from '../src/pairing/settled.js'
import {assignmentSolver} from '../src/pairing/solver.js'
import {bandStabiliser} from '../src/pairing/stabiliser.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../src/pairing/tolerances.js'
import type {Score} from '../src/model/edge.js'
import type {Ref} from '../src/model/ref.js'
import type {CostMatrix} from '../src/services/solver.js'
import {testMatchers} from '../test/utils/matchers.js'
import {CORPUS_PAGES, loadCorpusPage} from '../test/utils/corpus/corpus.js'

const PLACES = 1

const SHARE_PLACES = 0

const WHOLE = 100

const NOTHING = 0

const ONE = 1

const PASSES = 3

const took = async <Of>(work: () => Promise<Of>): Promise<{readonly of: Of; readonly ms: number}> => {
  let best = Number.POSITIVE_INFINITY
  let of = await work()
  for (let pass = NOTHING; pass < PASSES; pass += ONE) {
    const started = performance.now()
    of = await work()
    best = Math.min(best, performance.now() - started)
  }
  return {of, ms: best}
}

const readBlocks = (input: {
  readonly seats: readonly Ref[]
  readonly columns: readonly Ref[]
  readonly of: (node: Ref) => readonly Ref[]
}): {readonly blocks: number; readonly widest: number; readonly cells: number} => {
  const at = new Map([
    ...input.seats.map((node, index): readonly [string, number] => [`left|${address(node)}`, index]),
    ...input.columns.map((node, index): readonly [string, number] => [
      `right|${address(node)}`,
      input.seats.length + index,
    ]),
  ])
  const parent = Array.from({length: at.size}, (unused, index) => index)
  const root = (of: number): number => {
    let found = of
    while (parent[found] !== found) found = parent[found] ?? found
    return found
  }
  for (const seat of input.seats)
    for (const column of input.of(seat)) {
      const one = at.get(`left|${address(seat)}`)
      const other = at.get(`right|${address(column)}`)
      if (one === undefined || other === undefined) continue
      const [first, second] = [root(one), root(other)]
      if (first !== second) parent[second] = first
    }
  const sizes = new Map<number, number>()
  for (const index of parent.keys()) {
    const found = root(index)
    sizes.set(found, (sizes.get(found) ?? NOTHING) + ONE)
  }
  const joined = [...sizes.values()].filter((size) => size > ONE)
  const widest = joined.reduce((most, size) => Math.max(most, size), NOTHING)
  return {blocks: joined.length, widest, cells: widest * widest}
}

const readTimings = async (entry: {readonly page: string; readonly design: string}) => {
  const page = await loadCorpusPage(entry)
  const left = readPlaced(page.left)
  const right = readPlaced(page.right)
  const candidates = await took(() =>
    Effect.runPromise(nearestCandidates({left: page.left, right: page.right, keep: CANDIDATES_KEPT})),
  )
  const candidacy = candidates.of
  const pairs = left.flatMap((one) => candidacy.of(one.ref).map((ref) => ({one, ref})))
  const fit = await took(() =>
    Effect.runPromise(
      measuredScorer({
        left: page.left,
        right: page.right,
        candidacy,
        rules: MEASURED_TOLERANCES,
        dialect: NO_DIALECT,
        explained: [],
      }),
    ),
  )
  const scorer = fit.of
  const nodes = new Map([...left, ...right].map((sided) => [address(sided.ref), sided.node]))
  const scoring = await took(async () => {
    const scored = new Map<string, Score>()
    for (const {one, ref} of pairs) {
      const other = nodes.get(address(ref))
      if (other === undefined) continue
      scored.set(
        `${address(one.ref)}|${address(ref)}`,
        scorer({
          left: one.node,
          right: other,
          context: {parent: null, settled: NOTHING_SETTLED, seeds: [], claimed: new Set()},
        }),
      )
    }
    return scored
  })
  const scored = scoring.of
  const costs: CostMatrix = {
    left: left.map((sided) => sided.ref),
    right: right.map((sided) => sided.ref),
    of: (node: Ref) => candidacy.of(node),
    at: (one: Ref, other: Ref) => scored.get(`${address(one)}|${address(other)}`) ?? null,
  }
  const refuse = () => NOTHING
  const assignment = await took(() => Effect.runPromise(assignmentSolver({costs, refuse, deadline: {ms: 600_000}})))
  const solved = assignment.of.value
  const cover = await took(async () => coverResidue({solved, costs, refuse}))
  const whole = await took(() =>
    Effect.runPromise(
      runPairing({
        kind: 'fom-dom',
        left: page.left,
        right: page.right,
        seeds: [],
        previous: null,
        explained: null,
        carried: null,
        pairing: {
          matchers: testMatchers(),
          candidates: nearestCandidates,
          scorer: measuredScorer,
          solver: assignmentSolver,
          covers: [coverResidue],
          stabiliser: bandStabiliser,
        },
        deadline: {ms: 600_000},
        rules: MEASURED_TOLERANCES,
        dialect: NO_DIALECT,
        band: MEASURED_BAND,
        keep: CANDIDATES_KEPT,
        revision: '1',
      }),
    ),
  )
  const blocks = readBlocks({
    seats: left.map((sided) => sided.ref),
    columns: right.map((sided) => sided.ref),
    of: (node) => candidacy.of(node),
  })
  return {
    page: entry.page,
    design: left.length,
    blocks: blocks.blocks,
    widest: blocks.widest,
    cells: blocks.cells,
    pageNodes: right.length,
    candidates: pairs.length,
    edges: whole.of.value.edges.length,
    candidatesMs: candidates.ms,
    fitMs: fit.ms,
    scoringMs: scoring.ms,
    assignmentMs: assignment.ms,
    coverMs: cover.ms,
    wholeMs: whole.ms,
  }
}

type Timing = Awaited<ReturnType<typeof readTimings>>

const growth = (rows: readonly Timing[], of: (row: Timing) => number): string => {
  const points = rows.map((row) => ({
    size: Math.log(row.candidates),
    time: Math.log(Math.max(of(row), Number.EPSILON)),
  }))
  if (points.length < PASSES) return 'unread'
  const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, NOTHING) / values.length
  const sizes = mean(points.map((point) => point.size))
  const times = mean(points.map((point) => point.time))
  const spread = points.reduce((sum, point) => sum + (point.size - sizes) ** 2, NOTHING)
  if (spread === NOTHING) return 'unread'
  const together = points.reduce((sum, point) => sum + (point.size - sizes) * (point.time - times), NOTHING)
  return (together / spread).toFixed(2)
}

const row = (cells: readonly (string | number)[]): string => `| ${cells.join(' | ')} |`

const shown = (ms: number): string => ms.toFixed(PLACES)

const share = (ms: number, whole: number): string =>
  whole === NOTHING ? '' : `${((ms / whole) * WHOLE).toFixed(SHARE_PLACES)}%`

const timings: Timing[] = []
for (const entry of CORPUS_PAGES) timings.push(await readTimings(entry))
const ordered = timings.toSorted((one, other) => one.candidates - other.candidates)

console.log('# Where the pairing solve spends its time, per corpus page')
console.log('')
console.log('Each phase is called on its own with the output of the one before it, so the columns are')
console.log('attribution rather than a profile; `whole` is one `runPairing`, which scores and solves twice.')
console.log('')
console.log(
  row([
    'page',
    'design nodes',
    'page nodes',
    'candidates',
    'blocks',
    'widest block',
    'cells in it',
    'edges',
    'candidates ms',
    'fit ms',
    'scoring ms',
    'assignment ms',
    'cover ms',
    'whole ms',
  ]),
)
console.log(row(['---', '---', '---', '---', '---', '---', '---', '---', '---', '---', '---', '---', '---', '---']))
for (const one of ordered)
  console.log(
    row([
      one.page,
      one.design,
      one.pageNodes,
      one.candidates,
      one.blocks,
      one.widest,
      one.cells,
      one.edges,
      shown(one.candidatesMs),
      shown(one.fitMs),
      shown(one.scoringMs),
      shown(one.assignmentMs),
      shown(one.coverMs),
      shown(one.wholeMs),
    ]),
  )
console.log('')
console.log(row(['page', 'candidates', 'fit', 'scoring', 'assignment', 'cover', 'the rest of whole']))
console.log(row(['---', '---', '---', '---', '---', '---', '---']))
for (const one of ordered) {
  const named = one.candidatesMs + one.fitMs + one.scoringMs + one.assignmentMs + one.coverMs
  console.log(
    row([
      one.page,
      share(one.candidatesMs, one.wholeMs),
      share(one.fitMs, one.wholeMs),
      share(one.scoringMs, one.wholeMs),
      share(one.assignmentMs, one.wholeMs),
      share(one.coverMs, one.wholeMs),
      share(Math.max(NOTHING, one.wholeMs - named), one.wholeMs),
    ]),
  )
}
console.log('')
console.log(`Each phase is the best of ${String(PASSES)} passes. Growth is the slope of log time against log`)
console.log('candidate count, least squares over all nine pages, so an exponent of 1 is linear:')
console.log('')
console.log(row(['phase', 'exponent']))
console.log(row(['---', '---']))
for (const [phase, of] of [
  ['candidates', (one: Timing) => one.candidatesMs],
  ['fit', (one: Timing) => one.fitMs],
  ['scoring', (one: Timing) => one.scoringMs],
  ['assignment', (one: Timing) => one.assignmentMs],
  ['cover', (one: Timing) => one.coverMs],
  ['whole', (one: Timing) => one.wholeMs],
] as const)
  console.log(row([phase, growth(ordered, of)]))
