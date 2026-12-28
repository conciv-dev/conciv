import type {Unserved} from '../model/tree.js'
import {MEASURE_REPLY_CEILING} from '../pairing/tolerances.js'
import {readCssom} from './cssom-reader.js'
import {readDom} from './dom-reader.js'
import {establishIntervals, readingPlan, widthRange, PROBE_BUDGET, WIDTH_RANGE, type WidthRun} from './intervals.js'
import type {MeasureInput, Measurement, Taken, WholeReading} from './measurement.js'
import {statedIntervals} from './reply.js'
import {openMirror, type MirrorSlot} from './mirror.js'
import {printStructure} from './print.js'
import {readStamps} from './stamp-reader.js'
import type {Stamping, StampsInput} from './stamps.js'

export type PageTools = {
  readonly mirror: MirrorSlot
  readonly signal: AbortSignal
}

const MIN_SIDE = 200

const MAX_SIDE = 4000

const NOTHING = 0

const LIVE: Taken = {how: 'live'}

const side = (value: number): number => Math.min(MAX_SIDE, Math.max(MIN_SIDE, Math.round(value)))

const readRoot = (input: {
  readonly root: HTMLElement
  readonly width: number
  readonly interval: WidthRun
  readonly taken: Taken
}): WholeReading => {
  const {root} = input
  const dom = readDom({root})
  const cssom = readCssom({element: root})
  const stamped = readStamps({root})
  return {
    width: input.width,
    interval: input.interval,
    dom: dom.root,
    cssom: Object.values(cssom.byKey),
    stamps: stamped.stamps,
    claims: stamped.claims,
    taken: input.taken,
  }
}

const unestablished = (width: number): WidthRun => ({
  from: width,
  to: width,
  fromEdge: 'unestablished',
  toEdge: 'unestablished',
})

const pageRoute = (): string => `${location.pathname}${location.search}`

const oncePerWidth = (rows: readonly Unserved[]): readonly Unserved[] => [
  ...new Map(rows.map((row) => [row.width, row])).values(),
]

const framed = (unserved: readonly Unserved[], probes: number): number =>
  new TextEncoder().encode(JSON.stringify({measured: [], unserved, probes})).length

export const measurePage = async (input: MeasureInput, page: PageTools): Promise<Measurement> => {
  const live = document.documentElement.clientWidth
  const height = side(document.documentElement.clientHeight)
  const instead = live > NOTHING ? live : null
  const route = pageRoute()
  const asked = input.widths
  const range = widthRange({within: WIDTH_RANGE, widths: [...asked, live].filter((width) => width > NOTHING)})
  const refusals: Unserved[] = []
  const served = async (width: number): Promise<{readonly root: HTMLElement; readonly taken: Taken} | null> => {
    if (width === live) return {root: document.body, taken: LIVE}
    const opened = await openMirror({slot: page.mirror, route, width, height, signal: page.signal})
    if ('reason' in opened) {
      refusals.push({width, instead, reason: opened.reason})
      return null
    }
    return {root: opened.root, taken: {how: 'mirrored', limits: opened.limits}}
  }
  const search = await establishIntervals({
    range,
    boundaries: input.boundaries,
    budget: PROBE_BUDGET,
    print: async (width) => {
      const opened = await served(width)
      return opened === null ? null : printStructure(opened.root)
    },
  })
  for (const gap of search.unestablished) refusals.push({width: gap.from, instead, reason: gap.reason})
  const measured: WholeReading[] = []
  for (const planned of readingPlan({intervals: search.intervals, asked, live})) {
    const opened = await served(planned.width)
    if (opened !== null)
      measured.push(
        readRoot({root: opened.root, width: planned.width, interval: planned.interval, taken: opened.taken}),
      )
  }
  const fallback = instead ?? range.from
  if (measured.length === NOTHING && refusals.length > NOTHING)
    measured.push(readRoot({root: document.body, width: fallback, interval: unestablished(fallback), taken: LIVE}))
  const budget = MEASURE_REPLY_CEILING.bytes - framed(refusals, search.probes)
  const sent = statedIntervals({readings: measured, budget, instead})
  refusals.push(...sent.unserved)
  return {measured: sent.stated, unserved: oncePerWidth(refusals), probes: search.probes}
}

export const stampedPage = (_input: StampsInput): Stamping => ({stamps: [...readStamps({root: document.body}).stamps]})
