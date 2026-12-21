import type {CssomNode, DomNode} from '../model/nodes.js'
import type {Unserved} from '../model/tree.js'
import {readCssom} from './cssom-reader.js'
import {readDom} from './dom-reader.js'
import type {MeasureInput, Taken} from './measurement.js'
import {openMirror, type MirrorSlot} from './mirror.js'
import {readStamps} from './stamp-reader.js'
import type {PageStamp, Stamping, StampsInput} from './stamps.js'

export type PageMeasurement = {
  readonly measured: readonly {
    readonly width: number
    readonly dom: DomNode
    readonly cssom: readonly CssomNode[]
    readonly stamps: readonly PageStamp[]
    readonly taken: Taken
  }[]
  readonly unserved: readonly Unserved[]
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
  readonly taken: Taken
}): PageMeasurement['measured'][number] => {
  const {root} = input
  const dom = readDom({root})
  const cssom = readCssom({element: root})
  return {
    width: input.width,
    dom: dom.root,
    cssom: Object.values(cssom.byKey),
    stamps: readStamps({root}),
    taken: input.taken,
  }
}

const readLive = (width: number): PageMeasurement['measured'][number] =>
  readRoot({root: document.body, width, taken: LIVE})

const pageRoute = (): string => `${location.pathname}${location.search}`

export const measurePage = async (input: MeasureInput, page: PageTools): Promise<PageMeasurement> => {
  const live = document.documentElement.clientWidth
  const height = side(document.documentElement.clientHeight)
  const instead = live > NOTHING ? live : null
  const route = pageRoute()
  const measured: PageMeasurement['measured'][number][] = []
  const unserved: Unserved[] = []
  for (const width of input.widths) {
    if (width === live) {
      measured.push(readLive(width))
      continue
    }
    const opened = await openMirror({slot: page.mirror, route, width, height, signal: page.signal})
    if ('reason' in opened) unserved.push({width, instead, reason: opened.reason})
    else measured.push(readRoot({root: opened.root, width, taken: {how: 'mirrored', limits: opened.limits}}))
  }
  if (measured.length === NOTHING && unserved.length > NOTHING) measured.push(readLive(live))
  return {measured, unserved}
}

export const stampedPage = (_input: StampsInput): Stamping => ({stamps: [...readStamps({root: document.body})]})
