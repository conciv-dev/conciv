import type {CssomNode, DomNode} from '../model/nodes.js'
import type {MeasureInput} from './measurement.js'
import {readCssom} from './cssom-reader.js'
import {readDom} from './dom-reader.js'
import {readStamps} from './stamp-reader.js'
import type {Stamping, StampsInput} from './stamps.js'

export type PageMeasurement = {
  readonly measured: readonly {
    readonly width: number
    readonly dom: DomNode
    readonly cssom: readonly CssomNode[]
  }[]
  readonly missed: readonly number[]
}

export const measurePage = (input: MeasureInput): PageMeasurement => {
  const root = document.body
  const width = document.documentElement.clientWidth
  const dom = readDom({root})
  const cssom = readCssom({element: root})
  return {
    measured: [{width, dom: dom.root, cssom: Object.values(cssom.byKey)}],
    missed: input.widths.filter((asked) => asked !== width),
  }
}

export const stampedPage = (_input: StampsInput): Stamping => ({stamps: [...readStamps({root: document.body})]})
