import {
  type CheckOutput,
  ENTRIES_OF_A_PAGE,
  type IntervalFindings,
  MOST_ENTRIES,
  type ReachedBy,
  type ReadingGroup,
  type Unsent,
  type UnsentField,
} from './schemas.js'

const NOTHING = 0

const REACHED_BY: Readonly<Record<UnsentField, ReachedBy>> = {
  departures: 'findings',
  outscored: 'limit',
  tentative: 'limit',
  lost: 'limit',
  addressed: 'limit',
  readings: 'findings',
  'readings.seen': 'findings',
  unexplained: 'unexplained',
  unexpressible: 'limit',
  unpaired: 'limit',
  intervals: 'limit',
  'intervals.hints': 'limit',
  'intervals.unexpressible': 'limit',
  'intervals.unevaluable': 'limit',
  places: 'findings',
  honoured: 'findings',
  'pixels.differences': 'limit',
  'pixels.unattributed': 'limit',
  'pixels.pairs': 'limit',
  'pixels.sides': 'limit',
  'pixels.unweighed': 'limit',
}

const reachedBy = (input: {readonly field: UnsentField; readonly entries: number}): ReachedBy => {
  const route = REACHED_BY[input.field]
  if (route !== 'limit') return route
  return input.entries > MOST_ENTRIES ? 'unreachable' : route
}

const unsentRow = (input: {readonly field: UnsentField; readonly held: number; readonly left: number}): Unsent[] => {
  const {field, held, left} = input
  if (left === NOTHING) return []
  const total = held + left
  return [{field, held, left, total, reach: reachedBy({field, entries: total})}]
}

type Narrowing = {readonly unsent: Unsent[]; readonly limit: number}

const narrowList = <Row>(at: Narrowing, field: UnsentField, rows: readonly Row[]): Row[] => {
  const held = rows.slice(NOTHING, at.limit)
  at.unsent.push(...unsentRow({field, held: held.length, left: rows.length - held.length}))
  return held
}

const narrowQueue = (at: Narrowing, groups: readonly ReadingGroup[]): ReadingGroup[] => {
  const held: ReadingGroup[] = []
  let budget = at.limit
  let left = NOTHING
  for (const group of groups) {
    if (budget <= NOTHING) {
      left += group.seen.length
      continue
    }
    const seen = group.seen.slice(NOTHING, budget)
    left += group.seen.length - seen.length
    budget -= seen.length
    held.push({...group, seen})
  }
  at.unsent.push(...unsentRow({field: 'readings', held: held.length, left: groups.length - held.length}))
  at.unsent.push(...unsentRow({field: 'readings.seen', held: at.limit - budget, left}))
  return held
}

const narrowIntervals = (at: Narrowing, intervals: readonly IntervalFindings[]): IntervalFindings[] => {
  const held = intervals.slice(NOTHING, at.limit)
  at.unsent.push(...unsentRow({field: 'intervals', held: held.length, left: intervals.length - held.length}))
  const narrowed = held.map((interval) => ({
    ...interval,
    hints: interval.hints.slice(NOTHING, at.limit),
    unexpressible: interval.unexpressible.slice(NOTHING, at.limit),
    unevaluable: interval.unevaluable.slice(NOTHING, at.limit),
  }))
  const counted = (read: (one: IntervalFindings) => readonly unknown[]) => ({
    held: held.reduce((sum, one) => sum + Math.min(read(one).length, at.limit), NOTHING),
    left: held.reduce((sum, one) => sum + Math.max(read(one).length - at.limit, NOTHING), NOTHING),
  })
  at.unsent.push(
    ...unsentRow({field: 'intervals.hints', ...counted((one) => one.hints)}),
    ...unsentRow({field: 'intervals.unexpressible', ...counted((one) => one.unexpressible)}),
    ...unsentRow({field: 'intervals.unevaluable', ...counted((one) => one.unevaluable)}),
  )
  return narrowed
}

export const narrowedToAPage = (input: {
  readonly answer: CheckOutput
  readonly limit: number | null | undefined
}): CheckOutput => {
  const at: Narrowing = {unsent: [], limit: input.limit ?? ENTRIES_OF_A_PAGE}
  const {answer} = input
  const narrowed: CheckOutput = {
    ...answer,
    departures: narrowList(at, 'departures', answer.departures),
    outscored: narrowList(at, 'outscored', answer.outscored),
    tentative: narrowList(at, 'tentative', answer.tentative),
    lost: narrowList(at, 'lost', answer.lost),
    addressed: narrowList(at, 'addressed', answer.addressed),
    readings: narrowQueue(at, answer.readings),
    unexplained: narrowList(at, 'unexplained', answer.unexplained),
    unexpressible: narrowList(at, 'unexpressible', answer.unexpressible),
    unpaired: narrowList(at, 'unpaired', answer.unpaired),
    intervals: narrowIntervals(at, answer.intervals),
    places: narrowList(at, 'places', answer.places),
    honoured: narrowList(at, 'honoured', answer.honoured),
    pixels: {
      ...answer.pixels,
      differences: narrowList(at, 'pixels.differences', answer.pixels.differences),
      unattributed: narrowList(at, 'pixels.unattributed', answer.pixels.unattributed),
      pairs: narrowList(at, 'pixels.pairs', answer.pixels.pairs),
      sides: narrowList(at, 'pixels.sides', answer.pixels.sides),
      unweighed: narrowList(at, 'pixels.unweighed', answer.pixels.unweighed),
    },
  }
  return {...narrowed, unsent: at.unsent}
}
