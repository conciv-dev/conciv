import {linearSumAssignment} from 'linear-sum-assignment'

const NOTHING = 0

const CERTAINTY = 1

const SEPARATOR = '/'

const HALF = 0.5

export type SeatBallot = {
  readonly candidate: string
  readonly score: number
  readonly terms: Readonly<Record<string, number>>
  readonly chosen: boolean
}

export type HeldSeat = {
  readonly page: string | null
  readonly ballots: readonly SeatBallot[]
}

export type FrameSeat = {readonly design: string; readonly seat: HeldSeat}

export type Rival = (candidate: string, chosen: string) => boolean

export const isLineage: Rival = (candidate, chosen) =>
  candidate === chosen || candidate.startsWith(`${chosen}${SEPARATOR}`) || chosen.startsWith(`${candidate}${SEPARATOR}`)

const readParent = (key: string): string => {
  const at = key.lastIndexOf(SEPARATOR)
  return at < NOTHING ? '' : key.slice(NOTHING, at)
}

export const isSibling: Rival = (candidate, chosen) =>
  candidate !== chosen && readParent(candidate) === readParent(chosen)

const EVERY_RIVAL: Rival = () => true

const byScore = (ballots: readonly SeatBallot[]): SeatBallot | null =>
  ballots.reduce<SeatBallot | null>(
    (best, ballot) => (best === null || ballot.score > best.score ? ballot : best),
    null,
  )

const winner = (seat: HeldSeat): SeatBallot | null =>
  seat.ballots.find((ballot) => ballot.chosen) ?? byScore(seat.ballots)

const readRivals = (seat: HeldSeat, among: Rival): readonly SeatBallot[] => {
  const best = winner(seat)
  if (best === null) return []
  return seat.ballots.filter((ballot) => ballot !== best && among(ballot.candidate, best.candidate))
}

export const readRivalMargin = (seat: HeldSeat, among: Rival = EVERY_RIVAL): number | null => {
  const best = winner(seat)
  if (best === null) return null
  const second = byScore(readRivals(seat, among))?.score ?? null
  if (second === null) return CERTAINTY
  return best.score <= NOTHING ? NOTHING : CERTAINTY - second / best.score
}

export const readEccentricity = (seat: HeldSeat): number | null => {
  const best = winner(seat)
  if (best === null) return null
  const scores = seat.ballots.map((ballot) => ballot.score)
  const mean = scores.reduce((all, one) => all + one, NOTHING) / scores.length
  const spread = Math.sqrt(scores.reduce((all, one) => all + (one - mean) ** 2, NOTHING) / scores.length)
  const second = byScore(readRivals(seat, EVERY_RIVAL))?.score ?? null
  if (second === null) return CERTAINTY
  return spread > NOTHING ? (best.score - second) / spread : NOTHING
}

const sumTerms = (ballot: SeatBallot, terms: readonly string[]): number =>
  terms.reduce((all, term) => all + (ballot.terms[term] ?? NOTHING), NOTHING)

export const readTermLead = (seat: HeldSeat, terms: readonly string[]): number | null => {
  const best = winner(seat)
  if (best === null) return null
  const rivals = readRivals(seat, EVERY_RIVAL)
  if (rivals.length === NOTHING) return NOTHING
  const rival = rivals.reduce((most, ballot) => Math.max(most, sumTerms(ballot, terms)), -Infinity)
  return sumTerms(best, terms) - rival
}

export const readReciprocalMargin = (input: {
  readonly seat: HeldSeat
  readonly others: readonly FrameSeat[]
}): number | null => {
  const best = winner(input.seat)
  const {page} = input.seat
  if (best === null || page === null) return null
  const rivals = input.others.flatMap((other) =>
    other.seat.ballots.filter((ballot) => ballot.candidate === page).map((ballot) => ballot.score),
  )
  const rival = rivals.reduce<number | null>((most, score) => (most === null || score > most ? score : most), null)
  if (rival === null) return CERTAINTY
  return best.score <= NOTHING ? NOTHING : CERTAINTY - rival / best.score
}

export const readNullQuantile = (input: {
  readonly seat: HeldSeat
  readonly frame: readonly FrameSeat[]
}): number | null => {
  const best = winner(input.seat)
  if (best === null) return null
  const refused = input.frame.flatMap((other) =>
    other.seat.ballots.filter((ballot) => !ballot.chosen).map((ballot) => ballot.score),
  )
  if (refused.length === NOTHING) return CERTAINTY
  return refused.filter((score) => score < best.score).length / refused.length
}

export const readFalseAlarms = (input: {
  readonly seat: HeldSeat
  readonly frame: readonly FrameSeat[]
}): number | null => {
  const best = winner(input.seat)
  if (best === null) return null
  const refused = input.frame.flatMap((other) =>
    other.seat.ballots.filter((ballot) => !ballot.chosen).map((ballot) => ballot.score),
  )
  if (refused.length === NOTHING) return null
  const above = refused.filter((score) => score >= best.score).length
  const alarms = refused.length * ((above + CERTAINTY) / (refused.length + CERTAINTY))
  return -Math.log10(alarms)
}

type Row = {readonly design: string; readonly scores: ReadonlyMap<string, number>}

const readRows = (
  frame: readonly FrameSeat[],
  forbid: {readonly design: string; readonly page: string} | null,
): readonly Row[] =>
  frame.flatMap((held): readonly Row[] => {
    const scores = new Map<string, number>()
    for (const ballot of held.seat.ballots) {
      if (forbid !== null && held.design === forbid.design && ballot.candidate === forbid.page) continue
      scores.set(ballot.candidate, Math.max(scores.get(ballot.candidate) ?? NOTHING, ballot.score, NOTHING))
    }
    return scores.size === NOTHING ? [] : [{design: held.design, scores}]
  })

const padded = (input: {
  readonly rows: readonly Row[]
  readonly columns: readonly string[]
  readonly blocked: number
}): Float64Array[] => {
  const width = input.columns.length
  const height = input.rows.length
  const matrix = Array.from({length: height + width}, () => new Float64Array(height + width).fill(input.blocked))
  input.rows.forEach((row, at) => {
    const cells = matrix[at] ?? new Float64Array()
    input.columns.forEach((key, column) => {
      cells[column] = -(row.scores.get(key) ?? -input.blocked)
    })
    cells[width + at] = NOTHING
  })
  input.columns.forEach((unusedKey, column) => {
    const cells = matrix[height + column] ?? new Float64Array()
    cells[column] = NOTHING
    input.rows.forEach((unusedRow, at) => {
      cells[width + at] = NOTHING
    })
  })
  return matrix
}

const solve = (rows: readonly Row[]): {readonly total: number; readonly seated: ReadonlyMap<string, string>} => {
  const columns = [...new Set(rows.flatMap((row) => [...row.scores.keys()]))]
  const seated = new Map<string, string>()
  if (columns.length === NOTHING || rows.length === NOTHING) return {total: NOTHING, seated}
  const worst = rows.reduce(
    (most, row) => [...row.scores.values()].reduce((inner, score) => Math.max(inner, score), most),
    NOTHING,
  )
  const blocked = worst * (rows.length + CERTAINTY) + CERTAINTY
  const {rowAssignments} = linearSumAssignment(padded({rows, columns, blocked}), {maximaze: false})
  let total = NOTHING
  rows.forEach((row, at) => {
    const column = rowAssignments[at]
    const key = column === undefined ? undefined : columns[column]
    const score = key === undefined ? undefined : row.scores.get(key)
    if (key !== undefined && score !== undefined) {
      total += score
      seated.set(row.design, key)
    }
  })
  return {total, seated}
}

export const readAssignmentGap = (input: {
  readonly frame: readonly FrameSeat[]
  readonly design: string
  readonly page: string | null
}): number | null => {
  if (input.page === null) return null
  const rows = readRows(input.frame, null)
  const without = readRows(input.frame, {design: input.design, page: input.page})
  return solve(rows).total - solve(without).total
}

export const separates = (right: readonly number[], wrong: readonly number[]): number =>
  right.length === NOTHING || wrong.length === NOTHING
    ? Number.NaN
    : right
        .flatMap((one) => wrong.map((other): number => (other < one ? CERTAINTY : other === one ? HALF : NOTHING)))
        .reduce((all, one) => all + one, NOTHING) /
      (right.length * wrong.length)

const MULTIPLIER = 1664525

const INCREMENT = 1013904223

const MODULUS = 4294967296

const nextSeed = (seed: number): number => (seed * MULTIPLIER + INCREMENT) % MODULUS

export type PageSample = {readonly right: readonly number[]; readonly wrong: readonly number[]}

export const bootstrapSeparation = (input: {
  readonly pages: readonly PageSample[]
  readonly draws: number
  readonly seed: number
  readonly alpha: number
}): {readonly low: number; readonly high: number; readonly drawn: number} => {
  const drawn: number[] = []
  let seed = input.seed
  for (let draw = NOTHING; draw < input.draws; draw += CERTAINTY) {
    const right: number[] = []
    const wrong: number[] = []
    for (let pick = NOTHING; pick < input.pages.length; pick += CERTAINTY) {
      seed = nextSeed(seed)
      const page = input.pages[Math.floor((seed / MODULUS) * input.pages.length)]
      if (page === undefined) continue
      right.push(...page.right)
      wrong.push(...page.wrong)
    }
    const auc = separates(right, wrong)
    if (!Number.isNaN(auc)) drawn.push(auc)
  }
  drawn.sort((one, other) => one - other)
  const at = (share: number): number =>
    drawn[Math.min(drawn.length - CERTAINTY, Math.floor(share * drawn.length))] ?? NOTHING
  return {low: at(input.alpha / 2), high: at(CERTAINTY - input.alpha / 2), drawn: drawn.length}
}

export const readSurvival = (input: {
  readonly frame: readonly FrameSeat[]
  readonly design: string
  readonly page: string | null
  readonly noise: number
  readonly draws: number
  readonly seed: number
}): number | null => {
  if (input.page === null) return null
  let seed = input.seed
  let kept = NOTHING
  for (let draw = NOTHING; draw < input.draws; draw += CERTAINTY) {
    const shifted = input.frame.map((held) => ({
      design: held.design,
      seat: {
        page: held.seat.page,
        ballots: held.seat.ballots.map((ballot) => {
          seed = nextSeed(seed)
          return {...ballot, score: ballot.score + ((seed / MODULUS) * 2 - CERTAINTY) * input.noise}
        }),
      },
    }))
    if (solve(readRows(shifted, null)).seated.get(input.design) === input.page) kept += CERTAINTY
  }
  return kept / input.draws
}

export type SeatTriangle = {
  readonly component: string | null
  readonly stampedComponent: string | null
  readonly named: readonly string[]
  readonly stamped: readonly string[]
}

export const readCycleAgreement = (triangle: SeatTriangle): number | null => {
  if (triangle.named.length === NOTHING || triangle.stamped.length === NOTHING) return null
  return triangle.named.some((one) => triangle.stamped.includes(one)) ? CERTAINTY : NOTHING
}

export const readComponentJoin = (triangle: SeatTriangle): number | null => {
  if (triangle.component === null || triangle.stampedComponent === null) return null
  return triangle.component === triangle.stampedComponent ? CERTAINTY : NOTHING
}
