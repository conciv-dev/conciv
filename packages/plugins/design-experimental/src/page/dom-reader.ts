import {mintFingerprint} from '../model/fingerprint.js'
import type {Box} from '../model/geometry.js'
import type {DomNode, Mark} from '../model/nodes.js'
import type {DomReader} from '../services/measurer.js'
import {nodeKey} from './node-key.js'
import {readChildren} from './walk.js'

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

const readMarks = (element: HTMLElement): readonly Mark[] => {
  if (element instanceof HTMLImageElement)
    return [
      {
        kind: 'image',
        source: element.currentSrc === '' ? element.src : element.currentSrc,
        natural: {w: element.naturalWidth, h: element.naturalHeight},
        decorative: element.alt === '',
      },
    ]
  if (element instanceof HTMLVideoElement)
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
  const counter = {next: 0}
  const grow = (element: HTMLElement): DomNode => {
    const key = nodeKey(counter.next)
    counter.next += 1
    const children = readChildren(element).map(grow)
    const content = {
      tag: element.tagName.toLowerCase(),
      box: readBox(element),
      text: readText(element),
      marks: readMarks(element),
      role: element.getAttribute('role'),
      label: element.getAttribute('aria-label'),
    }
    const node: DomNode = {key, fingerprint: mintFingerprint(content), ...content, children}
    byKey[key] = node
    return node
  }
  return {root: grow(input.root), byKey}
}
