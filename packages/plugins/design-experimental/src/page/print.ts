import {mintFingerprint} from '../model/fingerprint.js'
import {readChildren, type PageElement} from './walk.js'

const ROW_GAP = 4

const ONE_ROW = 1

const NO_ROWS = 0

const NO_CHILDREN = 0

const LAYOUT: readonly string[] = [
  'display',
  'flex-direction',
  'flex-wrap',
  'position',
  'overflow-x',
  'overflow-y',
  'visibility',
]

const FIELD = '|'

const OPEN = '('

const CLOSE = ')'

const NEXT = ','

const countRows = (children: readonly PageElement[]): number => {
  const tops = children.map((child) => child.getBoundingClientRect().top).toSorted((left, right) => left - right)
  return tops.reduce((count, top, at) => {
    const before = tops[at - ONE_ROW]
    return before === undefined || top - before > ROW_GAP ? count + ONE_ROW : count
  }, NO_ROWS)
}

const countLines = (element: PageElement): number => {
  const range = element.ownerDocument.createRange()
  range.selectNodeContents(element)
  return range.getClientRects().length
}

const printElement = (element: PageElement, view: Window): string => {
  const children = readChildren(element)
  const style = view.getComputedStyle(element)
  const shape = [
    element.tagName.toLowerCase(),
    String(children.length),
    String(children.length === NO_CHILDREN ? countLines(element) : countRows(children)),
    ...LAYOUT.map((property) => style.getPropertyValue(property)),
  ].join(FIELD)
  return `${shape}${OPEN}${children.map((child) => printElement(child, view)).join(NEXT)}${CLOSE}`
}

export const printStructure = (root: HTMLElement): string | null => {
  const view = root.ownerDocument.defaultView
  return view === null ? null : mintFingerprint(printElement(root, view))
}
