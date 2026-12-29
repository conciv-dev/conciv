import {z} from 'zod'

export const IntervalEdgeSchema = z.enum(['range', 'declared', 'declared-unproved', 'bisected', 'unestablished'])

export type IntervalEdge = z.infer<typeof IntervalEdgeSchema>

export type WidthRange = {readonly from: number; readonly to: number}

export const WidthBandSchema = z.strictObject({
  from: z.number().int().nonnegative(),
  to: z.number().int().positive().nullable(),
})

export type WidthBand = z.infer<typeof WidthBandSchema>

export const WidthRunSchema = z.strictObject({
  from: z.number().int().positive(),
  to: z.number().int().positive(),
  fromEdge: IntervalEdgeSchema,
  toEdge: IntervalEdgeSchema,
})

export type WidthRun = z.infer<typeof WidthRunSchema>

export type WidthInterval = WidthRun & {readonly width: number}

export type Unestablished = WidthRange & {readonly reason: string}

export type IntervalSearch = {
  readonly intervals: readonly WidthRun[]
  readonly probes: number
  readonly unestablished: readonly Unestablished[]
}

export type WidthPrint = (width: number) => Promise<string | null>

type PlannedReading = {readonly interval: WidthRun; readonly width: number}

export const WIDTH_RANGE: WidthRange = {from: 360, to: 1920}

export const PROBE_BUDGET = 256

const UNPROBED = 'the page would not lay out at a width this interval needed, so the interval was never established'

const SPENT =
  'the page changed structure more often than this call had probes left to pin, so the rest is unestablished'

const SHARED =
  'the page changed structure more often than this interval had its share of the probes to pin, and the call kept the rest for the intervals after it, so this one is unestablished'

const ONE_PIXEL = 1

const NEXT = 1

const NONE = 0

const FIRST = 0

const HALF = 2

const declaredCuts = (range: WidthRange, boundaries: readonly number[]): readonly number[] =>
  [...new Set(boundaries.filter((px) => px > range.from && px <= range.to))].toSorted((left, right) => left - right)

const cutIntoRuns = (range: WidthRange, cuts: readonly number[]): readonly WidthRange[] => {
  const starts = [range.from, ...cuts]
  return starts.map((from, at) => {
    const after = starts[at + NEXT]
    return {from, to: after === undefined ? range.to : after - ONE_PIXEL}
  })
}

type CutSearch = {readonly cuts: readonly number[]; readonly through: number; readonly exhausted: boolean}

const cutsWithin = async (input: {
  readonly lo: number
  readonly hi: number
  readonly printLo: string
  readonly printHi: string
  readonly probe: WidthPrint
}): Promise<CutSearch> => {
  const {hi, lo, printHi, printLo, probe} = input
  if (printLo === printHi) return {cuts: [], through: hi, exhausted: false}
  if (hi - lo === ONE_PIXEL) return {cuts: [hi], through: hi, exhausted: false}
  const mid = lo + Math.floor((hi - lo) / HALF)
  const printMid = await probe(mid)
  if (printMid === null) return {cuts: [], through: lo, exhausted: true}
  const left = await cutsWithin({lo, hi: mid, printLo, printHi: printMid, probe})
  if (left.exhausted) return left
  const right = await cutsWithin({lo: mid, hi, printLo: printMid, printHi, probe})
  return {...right, cuts: [...left.cuts, ...right.cuts]}
}

const edgeAt = (input: {
  readonly at: number
  readonly range: WidthRange
  readonly held: ReadonlyMap<number, string>
}): IntervalEdge => {
  if (input.at === input.range.from || input.at === input.range.to + ONE_PIXEL) return 'range'
  const before = input.held.get(input.at - ONE_PIXEL)
  const here = input.held.get(input.at)
  return before !== undefined && before === here ? 'declared-unproved' : 'declared'
}

const cutRun = (input: {
  readonly run: WidthRange
  readonly inner: readonly number[]
  readonly fromEdge: IntervalEdge
  readonly toEdge: IntervalEdge
}): readonly WidthRun[] => {
  const starts = [input.run.from, ...input.inner]
  return starts.map((from, at) => {
    const after = starts[at + NEXT]
    return {
      from,
      to: after === undefined ? input.run.to : after - ONE_PIXEL,
      fromEdge: at === FIRST ? input.fromEdge : 'bisected',
      toEdge: after === undefined ? input.toEdge : 'bisected',
    }
  })
}

export const widthRange = (input: {readonly within: WidthRange; readonly widths: readonly number[]}): WidthRange => ({
  from: Math.min(input.within.from, ...input.widths),
  to: Math.max(input.within.to, ...input.widths),
})

type Spend = {count: number}

const sparely = (input: {
  readonly probe: WidthPrint
  readonly held: ReadonlyMap<number, string>
  readonly taken: Spend
  readonly share: number
  readonly before: number
}): WidthPrint => {
  const overran = (): boolean => input.taken.count - input.before >= input.share
  return async (width) => (overran() && input.held.get(width) === undefined ? null : input.probe(width))
}

const cutsOfRun = async (input: {
  readonly run: WidthRange
  readonly held: ReadonlyMap<number, string>
  readonly probe: WidthPrint
}): Promise<CutSearch> => {
  const printLo = input.held.get(input.run.from)
  const printHi = input.held.get(input.run.to)
  if (printLo === undefined || printHi === undefined)
    return {cuts: [], through: input.run.from - ONE_PIXEL, exhausted: true}
  return cutsWithin({lo: input.run.from, hi: input.run.to, printLo, printHi, probe: input.probe})
}

const gaveUpBecause = (input: {
  readonly taken: Spend
  readonly budget: number
  readonly share: number
  readonly before: number
}): string => {
  if (input.taken.count >= input.budget) return SPENT
  return input.taken.count - input.before >= input.share ? SHARED : UNPROBED
}

export const establishIntervals = async (input: {
  readonly range: WidthRange
  readonly boundaries: readonly number[]
  readonly budget: number
  readonly print: WidthPrint
}): Promise<IntervalSearch> => {
  const held = new Map<number, string>()
  const taken: Spend = {count: NONE}
  const probe = async (width: number): Promise<string | null> => {
    const seen = held.get(width)
    if (seen !== undefined) return seen
    if (taken.count >= input.budget) return null
    taken.count += NEXT
    const print = await input.print(width)
    if (print !== null) held.set(width, print)
    return print
  }
  const intervals: WidthRun[] = []
  const unestablished: Unestablished[] = []
  const runs = cutIntoRuns(input.range, declaredCuts(input.range, input.boundaries))
  for (const run of runs) {
    await probe(run.from)
    if (run.to !== run.from) await probe(run.to)
  }
  for (const [at, run] of runs.entries()) {
    const share = Math.ceil((input.budget - taken.count) / (runs.length - at))
    const before = taken.count
    const {cuts, through, exhausted} = await cutsOfRun({run, held, probe: sparely({probe, held, taken, share, before})})
    if (exhausted) {
      const from = cuts.length === NONE ? run.from : through + ONE_PIXEL
      unestablished.push({from, to: run.to, reason: gaveUpBecause({taken, budget: input.budget, share, before})})
      if (from === run.from) continue
    }
    intervals.push(
      ...cutRun({
        run: {from: run.from, to: through},
        inner: cuts,
        fromEdge: edgeAt({at: run.from, range: input.range, held}),
        toEdge: exhausted ? 'unestablished' : edgeAt({at: run.to + ONE_PIXEL, range: input.range, held}),
      }),
    )
  }
  return {intervals, probes: taken.count, unestablished}
}

const readingWidths = (input: {
  readonly interval: WidthRun
  readonly asked: readonly number[]
  readonly live: number
}): readonly number[] => {
  const {from, to} = input.interval
  const within = (width: number): boolean => width >= from && width <= to
  const inside = input.asked.filter(within)
  if (inside.length > NONE) return inside
  return [within(input.live) ? input.live : from + Math.floor((to - from) / HALF)]
}

export const unestablishedAt = (width: number): WidthRun => ({
  from: width,
  to: width,
  fromEdge: 'unestablished',
  toEdge: 'unestablished',
})

const covered = (input: {readonly intervals: readonly WidthRun[]; readonly width: number}): boolean =>
  input.intervals.some((one) => input.width >= one.from && input.width <= one.to)

export const readingPlan = (input: {
  readonly intervals: readonly WidthRun[]
  readonly asked: readonly number[]
  readonly live: number
}): readonly PlannedReading[] => {
  const wanted = new Set(input.asked)
  const planned = [
    ...input.asked
      .filter((width) => !covered({intervals: input.intervals, width}))
      .map((width) => ({interval: unestablishedAt(width), width})),
    ...input.intervals.flatMap((interval) =>
      readingWidths({interval, asked: input.asked, live: input.live}).map((width) => ({interval, width})),
    ),
  ]
  return [...new Map(planned.map((one) => [one.width, one])).values()].toSorted(
    (left, right) => Number(wanted.has(right.width)) - Number(wanted.has(left.width)),
  )
}
