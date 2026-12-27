export const CONCIV_UI =
  '[data-conciv-root], [data-conciv-overlay], [data-conciv-fonts], [data-conciv-properties], [data-conciv-toast], [data-conciv-mirror]'

export type PageElement = HTMLElement | SVGElement

const UNRENDERED: readonly string[] = [
  'script',
  'style',
  'link',
  'meta',
  'noscript',
  'template',
  'title',
  'base',
  'defs',
  'symbol',
  'clippath',
  'mask',
  'marker',
  'pattern',
  'filter',
  'lineargradient',
  'radialgradient',
  'desc',
  'metadata',
  'animate',
  'animatemotion',
  'animatetransform',
  'set',
  'view',
]

const readable = (element: PageElement): boolean =>
  !UNRENDERED.includes(element.tagName.toLowerCase()) && !element.matches(CONCIV_UI)

const isPageElement = (node: Element): node is PageElement => {
  const view = node.ownerDocument.defaultView
  if (view === null) return false
  return node instanceof view.HTMLElement || node instanceof view.SVGElement
}

export const readChildren = (element: PageElement): readonly PageElement[] =>
  Array.from(element.children).filter(isPageElement).filter(readable)
