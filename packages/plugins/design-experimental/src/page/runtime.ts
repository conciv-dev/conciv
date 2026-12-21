import type {Json} from '@conciv/frontend-plugin-api'
import type {PageOperation} from '@conciv/frontend-plugin-api/page'
import {z} from 'zod'
import type {CssomNode, DomNode} from '../model/nodes.js'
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
  readonly missed: readonly number[]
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

const ShownSchema = z.object({size: z.object({width: z.number(), height: z.number()}).nullable()})

type Shown = z.infer<typeof ShownSchema>

const operationNamed = (operations: readonly PageOperation[], name: string): PageOperation | undefined =>
  operations.find((operation) => operation.name === name)

const askViewport = async (operation: PageOperation, input: Json, signal: AbortSignal): Promise<Shown | null> => {
  try {
    const answered = ShownSchema.safeParse(await operation.run(input, signal))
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

export const measurePage = async (input: MeasureInput, page: PageTools): Promise<PageMeasurement> => {
  const get = operationNamed(page.operations, VIEWPORT_GET)
  const set = operationNamed(page.operations, VIEWPORT_SET)
  const started = get === undefined ? null : await askViewport(get, {}, page.signal)
  const live = started?.size?.width ?? document.documentElement.clientWidth
  const height = started?.size?.height ?? side(document.documentElement.clientHeight)
  const measured: PageMeasurement['measured'][number][] = []
  const missed: number[] = []
  const shown = {width: live, moved: false}
  try {
    for (const width of input.widths) {
      if (width === shown.width) {
        measured.push(readWidth(width))
        continue
      }
      if (set === undefined) {
        missed.push(width)
        continue
      }
      shown.moved = true
      const applied = await askViewport(set, {size: {width, height}}, page.signal)
      shown.width = applied?.size?.width ?? shown.width
      if (shown.width !== width) {
        missed.push(width)
        continue
      }
      await settled()
      measured.push(readWidth(width))
    }
  } finally {
    if (set !== undefined && shown.moved) await askViewport(set, {size: started?.size ?? null}, page.signal)
  }
  return {measured, missed}
}

export const stampedPage = (_input: StampsInput): Stamping => ({stamps: [...readStamps({root: document.body})]})
