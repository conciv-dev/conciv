import {
  ENTRIES_OF_A_PAGE,
  type GetOutput,
  type IntervalFindings,
  MOST_ENTRIES,
  type ReachedBy,
  type ReadUnsent,
  type ReadUnsentField,
} from './schemas.js'

const NOTHING = 0

const reachedBy = (entries: number): ReachedBy => (entries > MOST_ENTRIES ? 'unreachable' : 'limit')

const unsentRow = (input: {
  readonly field: ReadUnsentField
  readonly held: number
  readonly left: number
}): ReadUnsent[] =>
  input.left > NOTHING
    ? [
        {
          field: input.field,
          held: input.held,
          left: input.left,
          reach: reachedBy(input.held + input.left),
        },
      ]
    : []

type Narrowing = {readonly unsent: ReadUnsent[]; readonly limit: number; readonly inventory: number}

const narrowList = <Row>(
  at: Narrowing,
  field: ReadUnsentField,
  rows: readonly Row[],
  limit: number = at.limit,
): Row[] => {
  const held = rows.slice(NOTHING, limit)
  at.unsent.push(...unsentRow({field, held: held.length, left: rows.length - held.length}))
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

const readInventoryLimit = (input: {readonly limit: number | null | undefined; readonly firstRead?: boolean}): number =>
  input.limit ?? (input.firstRead === true ? MOST_ENTRIES : ENTRIES_OF_A_PAGE)

export const narrowedReadToAPage = (input: {
  readonly answer: GetOutput
  readonly limit: number | null | undefined
  readonly firstRead?: boolean
}): GetOutput => {
  const at: Narrowing = {unsent: [], limit: input.limit ?? ENTRIES_OF_A_PAGE, inventory: readInventoryLimit(input)}
  const {answer} = input
  const narrowed: GetOutput = {
    ...answer,
    unexpressible: narrowList(at, 'unexpressible', answer.unexpressible),
    intervals: narrowIntervals(at, answer.intervals),
    places: narrowList(at, 'places', answer.places),
    accounted: narrowList(at, 'accounted', answer.accounted, at.inventory),
    declared: narrowList(at, 'declared', answer.declared),
    unpaired: narrowList(at, 'unpaired', answer.unpaired, at.inventory),
    overclaimed: narrowList(at, 'overclaimed', answer.overclaimed),
  }
  return {...narrowed, unsent: at.unsent}
}
