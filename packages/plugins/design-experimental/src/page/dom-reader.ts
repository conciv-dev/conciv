import {mintFingerprint} from '../model/fingerprint.js'
import type {Box} from '../model/geometry.js'
import type {DomNode, Mark} from '../model/nodes.js'
import type {DomReader} from '../services/measurer.js'
import {readKeyedElements, type KeyedElement} from './keys.js'

const NO_SCROLL = 0

const readText = (element: HTMLElement): string | null => {
  const own = Array.from(element.childNodes)
    .filter((node) => node.nodeType === Node.TEXT_NODE)
    .map((node) => node.textContent ?? '')
    .join(' ')
    .replace(/\s+/gu, ' ')
    .trim()
  return own === '' ? null : own
}

const ownTextNodes = (element: HTMLElement): readonly ChildNode[] =>
  Array.from(element.childNodes).filter(
    (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== '',
  )

const readTextBoxes = (element: HTMLElement): readonly Box[] | null => {
  const view = element.ownerDocument.defaultView
  if (view === null) return null
  return ownTextNodes(element).flatMap((node) => {
    const range = element.ownerDocument.createRange()
    range.selectNodeContents(node)
    return Array.from(range.getClientRects()).map((rect) => ({
      x: rect.left + view.scrollX,
      y: rect.top + view.scrollY,
      w: rect.width,
      h: rect.height,
    }))
  })
}

const readRendered = (element: HTMLElement): string | null => {
  const whole = (element.textContent ?? '').replace(/\s+/gu, ' ').trim()
  return whole === '' ? null : whole
}

const readMarks = (element: HTMLElement): readonly Mark[] => {
  const view = element.ownerDocument.defaultView
  if (view === null) return []
  if (element instanceof view.HTMLImageElement)
    return [
      {
        kind: 'image',
        source: element.currentSrc === '' ? element.src : element.currentSrc,
        natural: {w: element.naturalWidth, h: element.naturalHeight},
        decorative: element.alt === '',
      },
    ]
  if (element instanceof view.HTMLVideoElement)
    return [
      {
        kind: 'video',
        source: element.currentSrc,
        natural: {w: element.videoWidth, h: element.videoHeight},
        decorative: false,
      },
    ]
  return []
}

const readBox = (element: HTMLElement): Box => {
  const rect = element.getBoundingClientRect()
  const view = element.ownerDocument.defaultView
  return {
    x: rect.left + (view?.scrollX ?? NO_SCROLL),
    y: rect.top + (view?.scrollY ?? NO_SCROLL),
    w: rect.width,
    h: rect.height,
  }
}

export const readDom: DomReader = (input) => {
  const byKey: Record<string, DomNode> = {}
  const grow = (keyed: KeyedElement): DomNode => {
    const {element} = keyed
    const children = keyed.children.map(grow)
    const content = {
      tag: element.tagName.toLowerCase(),
      box: readBox(element),
      text: readText(element),
      rendered: readRendered(element),
      marks: readMarks(element),
      role: element.getAttribute('role'),
      label: element.getAttribute('aria-label'),
    }
    const node: DomNode = {
      key: keyed.key,
      fingerprint: mintFingerprint(content),
      ...content,
      textBoxes: readTextBoxes(element),
      children,
    }
    byKey[keyed.key] = node
    return node
  }
  return {root: grow(readKeyedElements(input.root)), byKey}
}
