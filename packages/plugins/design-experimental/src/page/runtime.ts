import type {CssomNode, DomNode} from '../model/nodes.js'
import type {Unserved} from '../model/tree.js'
import {readCssom} from './cssom-reader.js'
import {readDom} from './dom-reader.js'
import {establishIntervals, readingPlan, widthRange, PROBE_BUDGET, WIDTH_RANGE, type WidthRun} from './intervals.js'
import type {MeasureInput, Taken} from './measurement.js'
import {openMirror, type MirrorSlot} from './mirror.js'
import {printStructure} from './print.js'
import {readStamps} from './stamp-reader.js'
import type {PageStamp, Stamping, StampsInput} from './stamps.js'

export type PageMeasurement = {
  readonly measured: readonly {
    readonly width: number
    readonly interval: WidthRun
    readonly dom: DomNode
    readonly cssom: readonly CssomNode[]
    readonly stamps: readonly PageStamp[]
    readonly taken: Taken
  }[]
  readonly unserved: readonly Unserved[]
  readonly probes: number
}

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
}): PageMeasurement['measured'][number] => {
  const {root} = input
  const dom = readDom({root})
  const cssom = readCssom({element: root})
  return {
    width: input.width,
    interval: input.interval,
    dom: dom.root,
    cssom: Object.values(cssom.byKey),
    stamps: readStamps({root}),
    taken: input.taken,
  }
}

const degenerate = (width: number): WidthRun => ({
  from: width,
  to: width,
  fromEdge: 'range',
  toEdge: 'range',
})

const pageRoute = (): string => `${location.pathname}${location.search}`

const oncePerWidth = (rows: readonly Unserved[]): readonly Unserved[] => [
  ...new Map(rows.map((row) => [row.width, row])).values(),
]

export const measurePage = async (input: MeasureInput, page: PageTools): Promise<PageMeasurement> => {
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
  const measured: PageMeasurement['measured'][number][] = []
  for (const planned of readingPlan({intervals: search.intervals, asked, live})) {
    const opened = await served(planned.width)
    if (opened !== null)
      measured.push(
        readRoot({root: opened.root, width: planned.width, interval: planned.interval, taken: opened.taken}),
      )
  }
  const unserved = oncePerWidth(refusals)
  const fallback = instead ?? range.from
  if (measured.length === NOTHING && unserved.length > NOTHING)
    measured.push(readRoot({root: document.body, width: fallback, interval: degenerate(fallback), taken: LIVE}))
  return {measured, unserved, probes: search.probes}
}

export const stampedPage = (_input: StampsInput): Stamping => ({stamps: [...readStamps({root: document.body})]})
