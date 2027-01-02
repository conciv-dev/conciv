import type {Box, Size} from '../model/geometry.js'
import {CONCIV_UI, type PageElement} from './walk.js'
import type {DomReader} from '../services/measurer.js'
import {type KeyedElement, readKeyedElements} from './keys.js'
import {type DomNode, type Mark, mintDomIdentity, type StatedElement} from '../model/nodes.js'

const NO_SCROLL = 0

const NO_SOURCE = ''

const HIDDEN_FROM_READERS = 'true'

const NOTHING_PAINTED = ''

const PAINTS_TEXT_WITH_NO_TEXT_NODE = 'placeholder'

const PAINTED_INSTEAD_OF_IT = 'value'

const collapsed = (text: string): string => text.replace(/\s+/gu, ' ').trim()

const attributeText = (element: PageElement, attribute: string): string =>
  collapsed(element.getAttribute(attribute) ?? NOTHING_PAINTED)

const readPainted = (element: PageElement): string | null => {
  if (attributeText(element, PAINTED_INSTEAD_OF_IT) !== NOTHING_PAINTED) return null
  const painted = attributeText(element, PAINTS_TEXT_WITH_NO_TEXT_NODE)
  return painted === NOTHING_PAINTED ? null : painted
}

const readText = (element: PageElement): string | null => {
  const own = collapsed(
    Array.from(element.childNodes)
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent ?? '')
      .join(' '),
  )
  return own === NOTHING_PAINTED ? readPainted(element) : own
}

const ownTextNodes = (element: PageElement): readonly ChildNode[] =>
  Array.from(element.childNodes).filter(
    (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== '',
  )

const readTextBoxes = (element: PageElement): readonly Box[] | null => {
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

const NOTHING_EXCLUDED: readonly string[] = []

const shownText = (element: Element): string => {
  const view = element.ownerDocument.defaultView
  return view !== null && element instanceof view.HTMLElement ? element.innerText : (element.textContent ?? '')
}

const withoutOne = (text: string, part: string): string => ` ${text} `.replace(` ${part} `, ' ')

const excludedTextsAbove = (root: PageElement): ReadonlyMap<Element, readonly string[]> => {
  const above = new Map<Element, string[]>()
  for (const excluded of root.querySelectorAll(CONCIV_UI)) {
    const parent = excluded.parentElement
    if (parent === null || parent.closest(CONCIV_UI) !== null) continue
    const text = collapsed(shownText(excluded))
    if (text === NOTHING_PAINTED) continue
    for (let holder: Element | null = parent; holder !== null; holder = holder.parentElement) {
      const held = above.get(holder)
      if (held === undefined) above.set(holder, [text])
      else held.push(text)
      if (holder === root) break
    }
  }
  return above
}

const readRendered = (input: {
  readonly element: PageElement
  readonly painted: string
  readonly excluded: readonly string[]
}): string | null => {
  const shown = input.excluded.reduce(withoutOne, collapsed(shownText(input.element)))
  const whole = collapsed(`${shown} ${input.painted}`)
  return whole === NOTHING_PAINTED ? null : whole
}

const statedViewBox = (element: SVGSVGElement): Size => {
  const stated = element.viewBox.baseVal
  return {w: stated.width, h: stated.height}
}

const readMarks = (element: PageElement): readonly Mark[] => {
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
  if (element instanceof view.SVGSVGElement)
    return [
      {
        kind: 'svg',
        source: NO_SOURCE,
        natural: statedViewBox(element),
        decorative: element.getAttribute('aria-hidden') === HIDDEN_FROM_READERS,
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

const readBox = (element: PageElement): Box => {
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
  const paintedUnder = new Map<string, string>()
  const excludedAbove = excludedTextsAbove(input.root)
  const grow = (keyed: KeyedElement): DomNode => {
    const {element} = keyed
    const children = keyed.children.map(grow)
    const painted = [readPainted(element), ...children.map((child) => paintedUnder.get(child.key) ?? null)]
      .flatMap((part) => (part === null ? [] : [part]))
      .join(' ')
    if (painted !== NOTHING_PAINTED) paintedUnder.set(keyed.key, painted)
    const stated: StatedElement = {
      tag: element.tagName.toLowerCase(),
      text: readText(element),
      rendered: readRendered({element, painted, excluded: excludedAbove.get(element) ?? NOTHING_EXCLUDED}),
      marks: readMarks(element),
      role: element.getAttribute('role'),
      label: element.getAttribute('aria-label'),
    }
    const node: DomNode = {
      key: keyed.key,
      fingerprint: mintDomIdentity(stated),
      ...stated,
      box: readBox(element),
      textBoxes: readTextBoxes(element),
      children,
    }
    byKey[keyed.key] = node
    return node
  }
  return {root: grow(readKeyedElements(input.root)), byKey}
}
