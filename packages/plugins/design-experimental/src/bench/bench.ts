import {Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {Mapping} from '../model/mapping.js'
import {CANDIDATES_KEPT, runPairing} from '../pairing/pair.js'
import {MEASURED_BAND, MEASURED_TOLERANCES} from '../pairing/tolerances.js'
import type {Bench, Contest, Edit, LabelledPage, PageScore, Placed, Report} from '../services/bench.js'
import type {Pairing} from '../services/pair.js'
import {applyEdit, WRAPPED} from './edits.js'

const BENCH_DEADLINE = {ms: 120_000}

const NO_DIALECT = {tokens: [], authored: () => null, containerQueries: false}

const pairPage = (input: {readonly page: LabelledPage; readonly pairing: Pairing}) =>
  runPairing({
    kind: input.page.kind,
    left: input.page.left,
    right: input.page.right,
    seeds: [],
    previous: null,
    pairing: input.pairing,
    deadline: BENCH_DEADLINE,
    rules: MEASURED_TOLERANCES,
    dialect: NO_DIALECT,
    band: MEASURED_BAND,
    keep: CANDIDATES_KEPT,
  })

export const readChosen = (mapping: Mapping): ReadonlyMap<string, string> =>
  new Map(mapping.edges.map((edge) => [edge.left.key, edge.right.key]))

export const accountFor = (input: {
  readonly gold: LabelledPage['gold']
  readonly chosen: ReadonlyMap<string, string>
}): Placed => {
  const truth = new Map(input.gold.map((link) => [link.left.key, link.right.key]))
  let matched = 0
  let missed = 0
  let error = 0
  for (const [left, right] of truth) {
    const got = input.chosen.get(left)
    if (got === undefined) missed += 1
    else if (got === right) matched += 1
    else error += 1
  }
  let spurious = 0
  for (const left of input.chosen.keys()) if (!truth.has(left)) spurious += 1
  return {matched, missed, spurious, error}
}

const countFlips = (input: {
  readonly before: ReadonlyMap<string, string>
  readonly after: ReadonlyMap<string, string>
  readonly edit: Edit
}): number => {
  let flipped = 0
  for (const [left, right] of input.before) {
    if (left === input.edit.target.key || left.endsWith(WRAPPED)) continue
    const now = input.after.get(left)
    if (now === undefined || (now !== right && now !== `${right}${WRAPPED}`)) flipped += 1
  }
  return flipped
}

const measurePage = (input: {
  readonly page: LabelledPage
  readonly pairing: Pairing
  readonly edits: readonly Edit[]
}): Effect.Effect<PageScore, DesignError> =>
  Effect.gen(function* measure() {
    const settled = yield* pairPage({page: input.page, pairing: input.pairing})
    const before = readChosen(settled.value)
    let flips = 0
    for (const edit of input.edits) {
      const edited = applyEdit(input.page, edit)
      if (edited === null) continue
      const after = yield* pairPage({page: edited, pairing: input.pairing})
      flips += countFlips({before, after: readChosen(after.value), edit})
    }
    return {page: input.page.page, placed: accountFor({gold: input.page.gold, chosen: before}), flips}
  })

const addPlaced = (totals: Placed, next: Placed): Placed => ({
  matched: totals.matched + next.matched,
  missed: totals.missed + next.missed,
  spurious: totals.spurious + next.spurious,
  error: totals.error + next.error,
})

const NO_PLACEMENTS: Placed = {matched: 0, missed: 0, spurious: 0, error: 0}

export const corpusBench: Bench = {
  run: (input) =>
    Effect.gen(function* run() {
      const pages = [...input.corpus.fit, ...input.corpus.judge]
      const scores: PageScore[] = []
      for (const page of pages) scores.push(yield* measurePage({page, pairing: input.pairing, edits: input.edits}))
      const report: Report = {
        placed: scores.reduce((totals, score) => addPlaced(totals, score.placed), NO_PLACEMENTS),
        flips: scores.reduce((total, score) => total + score.flips, 0),
        perPage: scores,
        fitted: input.corpus.fit.map((page) => page.page),
      }
      return report
    }),
  compare: (input) =>
    Effect.sync((): Contest => {
      const challengers = new Map(input.challenger.perPage.map((score) => [score.page, score.placed]))
      const pages = input.base.perPage.flatMap((score) => {
        const challenger = challengers.get(score.page)
        return challenger === undefined ? [] : [{page: score.page, base: score.placed, challenger}]
      })
      const better = (one: Placed, other: Placed) => one.matched - one.error - (other.matched - other.error)
      return {
        pages,
        won: pages.filter((paired) => better(paired.challenger, paired.base) > 0).length,
        lost: pages.filter((paired) => better(paired.challenger, paired.base) < 0).length,
        tied: pages.filter((paired) => better(paired.challenger, paired.base) === 0).length,
      }
    }),
}
