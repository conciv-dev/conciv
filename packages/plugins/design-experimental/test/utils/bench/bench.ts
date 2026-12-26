import {Effect} from 'effect'
import {readDesignFill, readPageFill, type DesignFill} from '../../../src/model/fill.js'
import {deltaE2000, readLab} from '../../../src/model/paint.js'
import type {DesignError} from '../../../src/errors/errors.js'
import type {Mapping} from '../../../src/model/mapping.js'
import {CANDIDATES_KEPT, runPairing} from '../../../src/pairing/pair.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../../src/pairing/tolerances.js'
import type {Bench, Contest, Edit, LabelledPage, PageScore, Placed, Report} from './service.js'
import type {Pairing} from '../../../src/model/pairing.js'
import {applyEdit, WRAPPED} from './edits.js'

const BENCH_DEADLINE = {ms: 120_000}

const BENCH_REVISION = 'bench'

const pairPage = (input: {readonly page: LabelledPage; readonly pairing: Pairing}) =>
  runPairing({
    kind: input.page.kind,
    left: input.page.left,
    right: input.page.right,
    seeds: [],
    previous: null,
    explained: null,
    carried: null,
    pairing: input.pairing,
    deadline: BENCH_DEADLINE,
    rules: MEASURED_TOLERANCES,
    dialect: NO_DIALECT,
    band: MEASURED_BAND,
    revision: BENCH_REVISION,
    keep: CANDIDATES_KEPT,
  })

const readPaired = (mapping: Mapping): ReadonlyMap<string, string> =>
  new Map(mapping.edges.map((edge) => [edge.left.key, edge.right.key]))

const accountFor = (input: {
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

const accountForFills = (input: {readonly page: LabelledPage; readonly mapping: Mapping}): PageScore['filled'] => {
  const readings: {surface: DesignFill['surface']; deltaE2000: number}[] = []
  let designUnstated = 0
  let pageUnstated = 0
  for (const edge of input.mapping.edges) {
    const left = input.page.left.byKey[edge.left.key]
    if (left === undefined) continue
    const fill = readDesignFill(left)
    const design = fill === null ? null : readLab(fill.color)
    if (fill === null || design === null) {
      designUnstated += 1
      continue
    }
    const stated = readPageFill(input.page.styles.byKey[edge.right.key], fill.surface)
    const page = stated === null ? null : readLab(stated)
    if (page === null) {
      pageUnstated += 1
      continue
    }
    readings.push({surface: fill.surface, deltaE2000: deltaE2000(design, page)})
  }
  const {flatAreaDeltaE2000, provisionalTextAndEdgeDeltaE2000} = MEASURED_TOLERANCES.color
  const beyond = readings.filter(
    (reading) =>
      reading.deltaE2000 > (reading.surface === 'flat' ? flatAreaDeltaE2000 : provisionalTextAndEdgeDeltaE2000),
  )
  return {readings, beyondProvisional: beyond.length, designUnstated, pageUnstated}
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
    const before = readPaired(settled.value)
    let flips = 0
    for (const edit of input.edits) {
      const edited = applyEdit(input.page, edit)
      if (edited === null) continue
      const after = yield* pairPage({page: edited, pairing: input.pairing})
      flips += countFlips({before, after: readPaired(after.value), edit})
    }
    return {
      page: input.page.page,
      placed: accountFor({gold: input.page.gold, chosen: before}),
      flips,
      filled: accountForFills({page: input.page, mapping: settled.value}),
    }
  })

const addPlaced = (totals: Placed, next: Placed): Placed => ({
  matched: totals.matched + next.matched,
  missed: totals.missed + next.missed,
  spurious: totals.spurious + next.spurious,
  error: totals.error + next.error,
})

const NO_PLACEMENTS: Placed = {matched: 0, missed: 0, spurious: 0, error: 0}

const addFilled = (totals: PageScore['filled'], next: PageScore['filled']): PageScore['filled'] => ({
  readings: [...totals.readings, ...next.readings],
  beyondProvisional: totals.beyondProvisional + next.beyondProvisional,
  designUnstated: totals.designUnstated + next.designUnstated,
  pageUnstated: totals.pageUnstated + next.pageUnstated,
})

const NO_FILLS: PageScore['filled'] = {readings: [], beyondProvisional: 0, designUnstated: 0, pageUnstated: 0}

export const corpusBench: Bench = {
  run: (input) =>
    Effect.gen(function* run() {
      const pages = [...input.corpus.fit, ...input.corpus.held]
      const scores: PageScore[] = []
      for (const page of pages) scores.push(yield* measurePage({page, pairing: input.pairing, edits: input.edits}))
      const report: Report = {
        placed: scores.reduce((totals, score) => addPlaced(totals, score.placed), NO_PLACEMENTS),
        flips: scores.reduce((total, score) => total + score.flips, 0),
        filled: scores.reduce((totals, score) => addFilled(totals, score.filled), NO_FILLS),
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
