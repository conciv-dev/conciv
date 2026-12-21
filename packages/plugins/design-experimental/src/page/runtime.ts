import type {Json} from '@conciv/frontend-plugin-api'
import type {PageOperation} from '@conciv/frontend-plugin-api/page'
import {z} from 'zod'
import type {CssomNode, DomNode} from '../model/nodes.js'
import type {Unserved} from '../model/tree.js'
import {readCssom} from './cssom-reader.js'
import {readDom} from './dom-reader.js'
import type {MeasureInput} from './measurement.js'
import {readStamps} from './stamp-reader.js'
import type {PageStamp, Stamping, StampsInput} from './stamps.js'

export type PageMeasurement = {
  readonly measured: readonly {
    readonly width: number
    readonly dom: DomNode
    readonly cssom: readonly CssomNode[]
    readonly stamps: readonly PageStamp[]
  }[]
  readonly unserved: readonly Unserved[]
}

export type PageTools = {
  readonly operations: readonly PageOperation[]
  readonly signal: AbortSignal
}

const VIEWPORT_GET = 'viewport.get'

const VIEWPORT_SET = 'viewport.set'

const MIN_SIDE = 200

const MAX_SIDE = 4000

const SETTLE_MS = 50

const NOTHING = 0

const NO_RESIZE = 'this page serves no viewport operation, so it can only be measured at the width it already has'

const REFUSED = 'the viewport operation did not take this page to that width'

const ViewportSchema = z.object({size: z.object({width: z.number(), height: z.number()}).nullable()})

type Viewport = z.infer<typeof ViewportSchema>

const operationNamed = (operations: readonly PageOperation[], name: string): PageOperation | undefined =>
  operations.find((operation) => operation.name === name)

const askViewport = async (operation: PageOperation, input: Json, signal: AbortSignal): Promise<Viewport | null> => {
  try {
    const answered = ViewportSchema.safeParse(await operation.run(input, signal))
    return answered.success ? answered.data : null
  } catch {
    return null
  }
}

const side = (value: number): number => Math.min(MAX_SIDE, Math.max(MIN_SIDE, Math.round(value)))

const settled = (): Promise<void> =>
  new Promise((resolve) => {
    const done = () => {
      resolve()
    }
    setTimeout(done, SETTLE_MS)
    requestAnimationFrame(() => requestAnimationFrame(done))
  })

const readWidth = (width: number): PageMeasurement['measured'][number] => {
  const root = document.body
  const dom = readDom({root})
  const cssom = readCssom({element: root})
  return {width, dom: dom.root, cssom: Object.values(cssom.byKey), stamps: readStamps({root})}
}

type Shown = {width: number; moved: boolean}

type Served = {readonly reading: PageMeasurement['measured'][number]} | {readonly unserved: Unserved}

const serveWidth = async (input: {
  readonly width: number
  readonly set: PageOperation | undefined
  readonly height: number
  readonly instead: number | null
  readonly shown: Shown
  readonly signal: AbortSignal
}): Promise<Served> => {
  const {width, set, shown, instead} = input
  if (width === shown.width) return {reading: readWidth(width)}
  if (set === undefined) return {unserved: {width, instead, reason: NO_RESIZE}}
  shown.moved = true
  const applied = await askViewport(set, {size: {width, height: input.height}}, input.signal)
  shown.width = applied?.size?.width ?? shown.width
  if (shown.width !== width) return {unserved: {width, instead, reason: REFUSED}}
  await settled()
  return {reading: readWidth(width)}
}

export const measurePage = async (input: MeasureInput, page: PageTools): Promise<PageMeasurement> => {
  const get = operationNamed(page.operations, VIEWPORT_GET)
  const set = operationNamed(page.operations, VIEWPORT_SET)
  const started = get === undefined ? null : await askViewport(get, {}, page.signal)
  const live = started?.size?.width ?? document.documentElement.clientWidth
  const height = started?.size?.height ?? side(document.documentElement.clientHeight)
  const instead = live > NOTHING ? live : null
  const measured: PageMeasurement['measured'][number][] = []
  const unserved: Unserved[] = []
  const shown: Shown = {width: live, moved: false}
  try {
    for (const width of input.widths) {
      const served = await serveWidth({width, set, height, instead, shown, signal: page.signal})
      if ('reading' in served) measured.push(served.reading)
      else unserved.push(served.unserved)
    }
  } finally {
    if (set !== undefined && shown.moved) await askViewport(set, {size: started?.size ?? null}, page.signal)
  }
  if (measured.length === NOTHING && unserved.length > NOTHING) {
    if (shown.moved) await settled()
    measured.push(readWidth(live))
  }
  return {measured, unserved}
}

export const stampedPage = (_input: StampsInput): Stamping => ({stamps: [...readStamps({root: document.body})]})
